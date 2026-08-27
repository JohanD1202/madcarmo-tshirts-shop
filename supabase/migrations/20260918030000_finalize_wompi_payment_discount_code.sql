-- ============================================================
-- Migration: finalize_wompi_payment_attempt — redención atómica del cupón
-- ============================================================
-- Contexto:
--   Continuación de 20260918020000 (prepare_wompi_payment ya calcula y
--   congela discount_code_id/discount_code/discount_code_percentage/
--   discount_code_amount en el snapshot de checkout_payload). Esta
--   migración es la mitad que realmente REDIME el cupón:
--
--   1. El INSERT de `orders` copia los 4 campos nuevos desde el snapshot
--      (mismo patrón que ya hace con newsletter_discount/
--      newsletter_discount_percentage) — nunca se recalculan acá, son el
--      mismo número que ya se le pidió cobrar a Wompi.
--
--   2. Si el snapshot trae discount_code_id, se inserta una fila en
--      discount_code_redemptions DENTRO del mismo bloque BEGIN/EXCEPTION
--      que ya envuelve la creación de orders/order_items (ver
--      20260911000000_finalize_wompi_payment_idempotent_recovery.sql) —
--      ningún mecanismo nuevo:
--        - Atomicidad: si el INSERT de la redención falla, todo el bloque
--          hace rollback (savepoint implícito) — el pedido tampoco queda
--          creado. El cupón nunca se redime sin que el pedido exista, ni
--          el pedido existe con un cupón que no llegó a redimirse.
--        - Doble redención (requisito 10/13): protegida por el índice
--          único discount_code_redemptions_code_email_key (ver
--          20260918000000_discount_codes.sql). Una condición de carrera
--          entre dos finalizaciones concurrentes para el mismo email+
--          código produce un unique_violation, capturado por el
--          EXCEPTION WHEN OTHERS ya existente exactamente igual que
--          cualquier otro fallo inesperado de ese bloque: status='error'
--          (reintentable), la reserva de stock asociada NO se libera de
--          inmediato (Defecto 3 de 20260911000000) — un reintento de la
--          MISMA condición de carrera vuelve a fallar igual hasta que la
--          reserva expira por TTL y cae en 'stock_conflict' (requiere
--          revisión manual), sin necesidad de un estado terminal nuevo.
--        - Idempotencia ante reintento/webhook duplicado: la guarda de
--          "ya se aprobó y ya tiene order_id" al inicio de la función
--          (sin cambios) sigue siendo la única puerta — un reintento de un
--          intento YA aprobado nunca vuelve a ejecutar este bloque, así
--          que nunca inserta una segunda redención para el mismo pedido.
--
--   Resto de la función: copiado tal cual de la versión vigente
--   (20260911000000_finalize_wompi_payment_idempotent_recovery.sql) —
--   mismo manejo de idempotencia/diagnóstico/reserva de stock, ningún
--   cambio de comportamiento fuera de lo descrito arriba. Misma firma de
--   6 parámetros: CREATE OR REPLACE sí reemplaza correctamente acá (a
--   diferencia de prepare_wompi_payment en la migración anterior).
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.finalize_wompi_payment_attempt(
  p_reference             TEXT,
  p_wompi_transaction_id  TEXT,
  p_wompi_status          TEXT,
  p_wompi_amount_in_cents BIGINT,
  p_wompi_currency        CHAR(3),
  p_wompi_payload         JSONB
)
RETURNS TABLE (order_id UUID, order_reference TEXT, already_processed BOOLEAN, attempt_status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt          public.payment_attempts%ROWTYPE;
  v_reservation       public.stock_reservations%ROWTYPE;
  v_order_id         UUID;
  v_order_reference  TEXT;
  v_payment_id       UUID;
  v_item             JSONB;
  -- ---- Diagnóstico (sin cambios) ----
  v_error_sqlstate     TEXT;
  v_error_message      TEXT;
  v_error_detail        TEXT;
  v_error_context        TEXT;
BEGIN
  SELECT * INTO v_attempt FROM public.payment_attempts WHERE reference = p_reference FOR UPDATE;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'Intento de pago no encontrado para la referencia %', p_reference;
  END IF;

  -- Idempotencia: ya se aprobó y ya tiene pedido — no repetir nada (ni
  -- pedido duplicado, ni una segunda redención del cupón, ni el caller
  -- reenviará el correo de confirmación).
  IF v_attempt.status = 'approved' AND v_attempt.order_id IS NOT NULL THEN
    SELECT o.reference INTO v_order_reference FROM public.orders o WHERE o.id = v_attempt.order_id;
    RETURN QUERY SELECT v_attempt.order_id, v_order_reference, TRUE, v_attempt.status;
    RETURN;
  END IF;

  -- Idempotencia: ya se resolvió antes en un estado REALMENTE terminal.
  IF v_attempt.status IN ('declined', 'voided', 'stock_conflict') THEN
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, TRUE, v_attempt.status;
    RETURN;
  END IF;

  -- Se deja registro de la última respuesta cruda de Wompi pase lo que
  -- pase (auditoría), antes de decidir qué hacer con ella.
  UPDATE public.payment_attempts
  SET wompi_transaction_id = p_wompi_transaction_id,
      wompi_status = p_wompi_status,
      wompi_payload = p_wompi_payload
  WHERE id = v_attempt.id;

  IF p_wompi_status = 'PENDING' THEN
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'pending'::TEXT;
    RETURN;
  END IF;

  IF p_wompi_status IN ('DECLINED', 'VOIDED', 'ERROR') THEN
    UPDATE public.payment_attempts SET status = lower(p_wompi_status) WHERE id = v_attempt.id;
    BEGIN
      PERFORM public.transition_stock_reservation(sr.id, 'released')
      FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'finalize_wompi_payment_attempt: % para % quedó registrado pero liberar su reserva falló: %',
        lower(p_wompi_status), p_reference, SQLERRM;
    END;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, lower(p_wompi_status);
    RETURN;
  END IF;

  IF p_wompi_status IS DISTINCT FROM 'APPROVED' THEN
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, v_attempt.status;
    RETURN;
  END IF;

  -- APPROVED: el monto/moneda que Wompi reporta como cobrado debe
  -- coincidir EXACTAMENTE con lo que se le pidió cobrar al iniciar el
  -- checkout (ver prepare_wompi_payment) — nunca se confía en un monto
  -- distinto, así haya llegado con una firma válida.
  IF p_wompi_amount_in_cents IS DISTINCT FROM v_attempt.amount_in_cents
     OR p_wompi_currency IS DISTINCT FROM v_attempt.currency THEN
    UPDATE public.payment_attempts SET status = 'error' WHERE id = v_attempt.id;
    BEGIN
      PERFORM public.transition_stock_reservation(sr.id, 'released')
      FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'finalize_wompi_payment_attempt: desajuste de monto/moneda de % quedó registrado pero liberar su reserva falló: %',
        p_reference, SQLERRM;
    END;
    RAISE WARNING 'Monto/moneda reportado por Wompi (% %) no coincide con el intento de pago % (% %)',
      p_wompi_amount_in_cents, p_wompi_currency, p_reference, v_attempt.amount_in_cents, v_attempt.currency;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END IF;

  -- ---- Verificación de la reserva asociada (camisetas y/o gorras) ----
  SELECT * INTO v_reservation FROM public.stock_reservations WHERE payment_attempt_id = v_attempt.id FOR UPDATE;

  IF FOUND THEN
    IF v_reservation.status = 'active' AND v_reservation.expires_at < NOW() THEN
      PERFORM public.transition_stock_reservation(v_reservation.id, 'expired');
      v_reservation.status := 'expired';
    END IF;

    IF v_reservation.status <> 'active' THEN
      UPDATE public.payment_attempts SET status = 'stock_conflict' WHERE id = v_attempt.id;
      RAISE WARNING 'payment_attempt % (Wompi %) fue aprobado pero su stock_reservation % ya no está active (status=%) — no se crea el pedido, requiere revisión manual del cobro',
        p_reference, p_wompi_transaction_id, v_reservation.id, v_reservation.status;
      RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'stock_conflict'::TEXT;
      RETURN;
    END IF;
  END IF;

  -- Crear el pedido real desde el snapshot YA PRECIADO en
  -- prepare_wompi_payment — nunca se vuelve a recalcular precio/
  -- promociones/cupón acá: lo que Wompi cobró de verdad es este total,
  -- fijado por la firma de integridad desde que se inició el pago.
  BEGIN
    INSERT INTO public.orders (
      profile_id, recipient_name, recipient_document_type, recipient_document_number,
      shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
      customer_name, customer_email, customer_document, customer_phone,
      subtotal, discount, newsletter_discount, newsletter_discount_percentage,
      discount_code_id, discount_code, discount_code_amount, discount_code_percentage,
      shipping_cost, total, status
    )
    VALUES (
      v_attempt.profile_id,
      v_attempt.checkout_payload->>'recipient_name',
      NULLIF(v_attempt.checkout_payload->>'recipient_document_type', ''),
      NULLIF(v_attempt.checkout_payload->>'recipient_document_number', ''),
      v_attempt.checkout_payload->>'shipping_department',
      v_attempt.checkout_payload->>'shipping_city',
      v_attempt.checkout_payload->>'shipping_address',
      v_attempt.checkout_payload->>'shipping_neighborhood',
      NULLIF(v_attempt.checkout_payload->>'shipping_complement', ''),
      NULLIF(v_attempt.checkout_payload->>'shipping_notes', ''),
      v_attempt.checkout_payload->>'shipping_phone',
      v_attempt.checkout_payload->>'customer_name',
      v_attempt.checkout_payload->>'customer_email',
      v_attempt.checkout_payload->>'customer_document',
      v_attempt.checkout_payload->>'customer_phone',
      (v_attempt.checkout_payload->>'subtotal')::NUMERIC,
      (v_attempt.checkout_payload->>'discount')::NUMERIC,
      (v_attempt.checkout_payload->>'newsletter_discount')::NUMERIC,
      NULLIF(v_attempt.checkout_payload->>'newsletter_discount_percentage', '')::SMALLINT,
      NULLIF(v_attempt.checkout_payload->>'discount_code_id', '')::UUID,
      NULLIF(v_attempt.checkout_payload->>'discount_code', ''),
      COALESCE((v_attempt.checkout_payload->>'discount_code_amount')::NUMERIC, 0),
      NULLIF(v_attempt.checkout_payload->>'discount_code_percentage', '')::SMALLINT,
      (v_attempt.checkout_payload->>'shipping_cost')::NUMERIC,
      (v_attempt.checkout_payload->>'total')::NUMERIC,
      'confirmed'
    )
    RETURNING id, reference INTO v_order_id, v_order_reference;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_attempt.checkout_payload->'items')
    LOOP
      INSERT INTO public.order_items (
        order_id, variant_id, product_id, product_type, quantity, unit_price, product_name, color, size, image_url, product_reference
      ) VALUES (
        v_order_id,
        (v_item->>'variant_id')::UUID,
        (v_item->>'product_id')::UUID,
        COALESCE(v_item->>'product_type', 'tshirt'),
        (v_item->>'quantity')::INT,
        (v_item->>'unit_price')::NUMERIC,
        v_item->>'product_name',
        v_item->>'color',
        v_item->>'size',
        v_item->>'image_url',
        v_item->>'product_reference'
      );
    END LOOP;

    -- ---- Redención atómica del cupón (NUEVO) ----
    -- Solo si el snapshot trae un cupón aplicado. Dentro del mismo
    -- bloque BEGIN/EXCEPTION que la creación del pedido: si esta fila
    -- falla (ej. unique_violation por doble redención concurrente), TODO
    -- este bloque hace rollback — el pedido tampoco queda creado, y el
    -- EXCEPTION WHEN OTHERS de más abajo maneja el caso exactamente igual
    -- que cualquier otro fallo inesperado (ver cabecera de esta migración).
    IF (v_attempt.checkout_payload->>'discount_code_id') IS NOT NULL THEN
      INSERT INTO public.discount_code_redemptions (
        discount_code_id, order_id, customer_email, discount_percentage, discount_amount
      ) VALUES (
        (v_attempt.checkout_payload->>'discount_code_id')::UUID,
        v_order_id,
        v_attempt.checkout_payload->>'customer_email',
        NULLIF(v_attempt.checkout_payload->>'discount_code_percentage', '')::SMALLINT,
        COALESCE((v_attempt.checkout_payload->>'discount_code_amount')::NUMERIC, 0)
      );
    END IF;

    -- Consume la reserva (si existía): descuenta on_hand y registra
    -- inventory_movements(sale) por cada línea (tshirt y/o cap).
    IF v_reservation.id IS NOT NULL THEN
      PERFORM public.transition_stock_reservation(v_reservation.id, 'consumed', v_order_id);
    END IF;

    -- Se inserta en 'pending' y se actualiza a 'approved' en un segundo
    -- paso para que el UPDATE dispare payment_sync_orders_paid_at_from_payment.
    INSERT INTO public.payment (order_id, status, amount, provider)
    VALUES (v_order_id, 'pending', (v_attempt.checkout_payload->>'total')::NUMERIC, 'wompi')
    RETURNING id INTO v_payment_id;

    UPDATE public.payment
    SET status = 'approved',
        provider_transaction_id = p_wompi_transaction_id,
        external_reference = v_attempt.reference,
        currency = p_wompi_currency,
        payment_date = NOW(),
        provider_response = p_wompi_payload
    WHERE id = v_payment_id;

    UPDATE public.payment_attempts
    SET status = 'approved', order_id = v_order_id
    WHERE id = v_attempt.id;
  EXCEPTION WHEN OTHERS THEN
    -- Savepoint implícito: revierte el INSERT del pedido, de la redención
    -- del cupón (si se había llegado a insertar) y de cualquier 'consumed'
    -- aplicado más arriba en este mismo bloque. La reserva NO se libera
    -- de inmediato (Defecto 3 de 20260911000000, sin cambios): se deja
    -- 'active' (si sigue dentro de su TTL) para permitir un reintento
    -- seguro con la MISMA reserva.
    GET STACKED DIAGNOSTICS
      v_error_sqlstate = RETURNED_SQLSTATE,
      v_error_message = MESSAGE_TEXT,
      v_error_detail = PG_EXCEPTION_DETAIL,
      v_error_context = PG_EXCEPTION_CONTEXT;

    UPDATE public.payment_attempts
    SET status = 'error',
        last_error = format('[%s] %s', v_error_sqlstate, v_error_message),
        last_error_detail = jsonb_build_object('detail', v_error_detail, 'context', v_error_context)
    WHERE id = v_attempt.id;

    RAISE WARNING 'finalize_wompi_payment_attempt: fallo creando el pedido para % (reserva %, se deja la reserva tal cual para permitir un reintento seguro dentro de su TTL): [%] % — detail: % — context: %',
      p_reference, v_reservation.id, v_error_sqlstate, v_error_message, v_error_detail, v_error_context;

    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END;

  RETURN QUERY SELECT v_order_id, v_order_reference, FALSE, 'approved'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.finalize_wompi_payment_attempt IS 'Única forma de convertir un payment_attempt en un pedido real (orders+order_items+payment), y solo cuando Wompi reporta APPROVED con monto/moneda coincidentes Y (si aplica) su stock_reservation sigue active. Si el snapshot trae un cupón aplicado, lo redime atómicamente (INSERT en discount_code_redemptions) dentro de la MISMA transacción que crea el pedido — el cupón nunca se redime sin pedido creado, ni el pedido existe con un cupón sin redimir. Doble redención concurrente cae en el mismo manejo de error/reintento genérico que cualquier otro fallo inesperado de este bloque (ver 20260918030000). Idempotente ante reintentos/eventos duplicados de Wompi. SOLO invocable por service_role (webhook/servidor) — nunca desde el navegador.';

REVOKE ALL ON FUNCTION public.finalize_wompi_payment_attempt FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_wompi_payment_attempt TO service_role;

COMMIT;
