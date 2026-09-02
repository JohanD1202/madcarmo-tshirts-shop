-- ============================================================
-- Migration: finalize_wompi_payment_attempt — RESTAURA el poblado de
-- order_items.tshirt_variant_id / cap_variant_id (regresión introducida por
-- 20260918030000)
-- ============================================================
-- CAUSA RAÍZ (confirmada por lectura del historial de migraciones):
--
--   20260912000000_order_items_variant_fk_per_product_type.sql corrigió la
--   FK incorrecta de order_items.variant_id agregando DOS columnas nuevas
--   (tshirt_variant_id -> tshirt_variants, cap_variant_id -> cap_variants),
--   un CHECK (order_items_variant_matches_product_type) que EXIGE que la
--   columna correspondiente al product_type esté poblada, y un trigger
--   (order_items_enforce_variant_product_consistency). En esa misma
--   migración se actualizó finalize_wompi_payment_attempt para que el
--   INSERT de order_items poblara tshirt_variant_id/cap_variant_id según
--   product_type.
--
--   Poco después, 20260918030000_finalize_wompi_payment_discount_code.sql
--   volvió a hacer CREATE OR REPLACE de finalize_wompi_payment_attempt para
--   agregar la redención atómica del cupón — pero su cabecera dice
--   explícitamente: "Resto de la función: copiado tal cual de la versión
--   vigente (20260911000000_finalize_wompi_payment_idempotent_recovery.sql)".
--   20260911000000 es ANTERIOR a la corrección de la FK: su INSERT de
--   order_items NO conoce tshirt_variant_id/cap_variant_id. Al partir de
--   ahí en vez de partir de 20260912000000, la versión 20260918030000
--   perdió silenciosamente el poblado de esas dos columnas, mientras que el
--   CHECK y el trigger de 20260912000000 siguen vigentes en la tabla.
--
--   Resultado en el flujo real de pago (con todas las migraciones
--   aplicadas): Wompi aprueba el cobro -> finalize_wompi_payment_attempt
--   llega al INSERT de order_items -> inserta tshirt_variant_id = NULL y
--   cap_variant_id = NULL para TODA línea de camiseta o gorra -> viola
--   `order_items_variant_matches_product_type`
--   ([23514] check constraint) -> el bloque BEGIN/EXCEPTION WHEN OTHERS
--   hace rollback del pedido, deja payment_attempts.status = 'error' (con
--   el error real ya en last_error/last_error_detail desde 20260910000000)
--   y NO libera la reserva (Defecto 3 de 20260911000000). El frontend
--   mapea attempt_status = 'error' a la vista "declined" y muestra
--   "Tu pago fue rechazado / tu pedido no fue confirmado", aunque el cobro
--   en Wompi sí ocurrió.
--
--   Encaja con todos los síntomas reportados:
--     - Wompi aprueba, pero no se crea el pedido.
--     - Se muestra "Tu pago fue rechazado".
--     - El carrito ya se vació (comportamiento preexistente: se limpia al
--       redirigir a Wompi, ver app/carrito/page.tsx -> handleRedirecting).
--     - La reserva de stock queda 'active' (ni consumida ni liberada) hasta
--       que expira por TTL; on_hand NO se descuenta. Todo reintento con
--       APPROVED vuelve a fallar en el mismo CHECK hasta que la reserva
--       expira y el intento cae en 'stock_conflict'.
--     - Solo un carrito 100% de combos podía crear pedido (para 'combo' el
--       CHECK exige ambas columnas NULL, que es justo lo que este INSERT
--       hacía para todo).
--
-- ALCANCE (mínimo posible — un único CREATE OR REPLACE, misma firma de 6
-- parámetros, sin tocar esquema, constraints, triggers, RLS ni ninguna
-- otra función):
--   El cuerpo se reproduce BYTE A BYTE desde la versión vigente
--   (20260918030000_finalize_wompi_payment_discount_code.sql) con EXACTAMENTE
--   dos cambios, ambos tomados sin modificar de
--   20260912000000_order_items_variant_fk_per_product_type.sql:
--     1. DECLARE: se agrega `v_item_product_type TEXT;`.
--     2. En el LOOP de items del bloque de creación del pedido: se calcula
--        `v_item_product_type := COALESCE(v_item->>'product_type', 'tshirt');`
--        y el INSERT de order_items ahora puebla
--        tshirt_variant_id / cap_variant_id según ese valor
--        (CASE ... THEN (v_item->>'variant_id')::UUID END), y usa
--        v_item_product_type para la columna product_type.
--   La redención atómica del cupón (discount_code_redemptions), la
--   idempotencia, el manejo de DECLINED/VOIDED/ERROR/stock_conflict, la
--   verificación de monto/moneda, la verificación de la reserva, la
--   recuperación segura tras un fallo interno (reserva NO liberada) y el
--   diagnóstico (last_error/last_error_detail) quedan EXACTAMENTE igual.
--
-- Garantías que se mantienen sin cambios:
--   - order_id ya seteado -> nunca se crea otro pedido (idempotencia).
--   - Un segundo webhook / reintento de un intento YA aprobado corta en la
--     primera guarda (status='approved' AND order_id IS NOT NULL) — nunca
--     inserta un segundo pedido, pago, movimiento de inventario ni una
--     segunda redención de cupón.
--   - Nunca se descuenta on_hand dos veces (transition_stock_reservation
--     sigue siendo idempotente: no-op si la reserva ya no está 'active').
--   - Un DECLINED real de Wompi sigue liberando la reserva y devolviendo
--     'declined' — el flujo negativo no cambia.
--
-- Verificación recomendada tras aplicar (Sandbox):
--   1. Checkout con una camiseta -> pagar en Wompi Sandbox con tarjeta
--      aprobada (4242 4242 4242 4242) -> /carrito/retorno debe mostrar
--      "¡Tu pedido fue confirmado!" con su referencia.
--   2. SELECT status, order_id, last_error FROM payment_attempts
--      ORDER BY created_at DESC LIMIT 1;  -> status='approved',
--      order_id NOT NULL, last_error NULL.
--   3. SELECT product_type, tshirt_variant_id, cap_variant_id
--      FROM order_items WHERE order_id = '<ese order_id>';  -> la columna
--      correspondiente al tipo, poblada.
--   4. stock_reservations de ese intento -> status='consumed';
--      inventory_movements -> una fila 'sale' por línea; on_hand descontado.
--   5. Repetir el mismo webhook (reenviar el evento desde el panel de
--      Wompi, o volver a /carrito/retorno?ref=...&id=...) -> NO crea un
--      segundo pedido (already_processed=TRUE).
--   6. Checkout + tarjeta declinada de Sandbox -> "Tu pago fue rechazado",
--      payment_attempts.status='declined', reserva 'released', sin pedido.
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
  -- NUEVO (restaurado desde 20260912000000): tipo de la línea que se está
  -- insertando — decide cuál de tshirt_variant_id/cap_variant_id se puebla.
  v_item_product_type TEXT;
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
      v_item_product_type := COALESCE(v_item->>'product_type', 'tshirt');

      -- RESTAURADO desde 20260912000000: tshirt_variant_id/cap_variant_id se
      -- pueblan según product_type — es lo que satisface el CHECK
      -- order_items_variant_matches_product_type (y el trigger
      -- order_items_enforce_variant_product_consistency). variant_id se
      -- conserva tal cual (histórico, sin FK). Para 'combo' ambas quedan
      -- NULL (el CHECK lo exige así).
      INSERT INTO public.order_items (
        order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
        quantity, unit_price, product_name, color, size, image_url, product_reference
      ) VALUES (
        v_order_id,
        (v_item->>'variant_id')::UUID,
        CASE WHEN v_item_product_type = 'tshirt' THEN (v_item->>'variant_id')::UUID END,
        CASE WHEN v_item_product_type = 'cap' THEN (v_item->>'variant_id')::UUID END,
        (v_item->>'product_id')::UUID,
        v_item_product_type,
        (v_item->>'quantity')::INT,
        (v_item->>'unit_price')::NUMERIC,
        v_item->>'product_name',
        v_item->>'color',
        v_item->>'size',
        v_item->>'image_url',
        v_item->>'product_reference'
      );
    END LOOP;

    -- ---- Redención atómica del cupón (ver 20260918030000) ----
    -- Solo si el snapshot trae un cupón aplicado. Dentro del mismo bloque
    -- BEGIN/EXCEPTION que la creación del pedido: si esta fila falla (ej.
    -- unique_violation por doble redención concurrente), TODO este bloque
    -- hace rollback — el pedido tampoco queda creado.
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

COMMENT ON FUNCTION public.finalize_wompi_payment_attempt IS 'Única forma de convertir un payment_attempt en un pedido real (orders+order_items+payment), y solo cuando Wompi reporta APPROVED con monto/moneda coincidentes Y (si aplica) su stock_reservation sigue active. order_items.tshirt_variant_id/cap_variant_id se pueblan según product_type (RESTAURADO en 20261011000000 tras la regresión de 20260918030000, que lo había perdido al partir de 20260911000000 en vez de 20260912000000 — sin ese poblado, el CHECK order_items_variant_matches_product_type rechazaba toda compra de camiseta/gorra y el pago aprobado terminaba como attempt_status=error). Si el snapshot trae un cupón aplicado, lo redime atómicamente (INSERT en discount_code_redemptions) dentro de la MISMA transacción que crea el pedido. Idempotente ante reintentos/eventos duplicados de Wompi: order_id ya seteado nunca crea otro pedido; status=error no es terminal (permite reintento seguro tras un fallo interno). Captura y persiste el error real en payment_attempts.last_error/last_error_detail ante cualquier fallo inesperado. SOLO invocable por service_role (webhook/servidor) — nunca desde el navegador.';

REVOKE ALL ON FUNCTION public.finalize_wompi_payment_attempt FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_wompi_payment_attempt TO service_role;

COMMIT;
