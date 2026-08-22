-- ============================================================
-- Migration: diagnóstico server-side de fallos en finalize_wompi_payment_attempt
-- ============================================================
-- Contexto:
--   Reporte: "Wompi aprueba el pago de una gorra, pero la aplicación
--   termina diciendo que el pedido no se creó correctamente". Auditoría
--   línea por línea de prepare_wompi_payment / transition_stock_reservation
--   / finalize_wompi_payment_attempt comparando la rama 'tshirt' contra la
--   rama 'cap': son estructuralmente simétricas (mismo algoritmo, mismas
--   tablas equivalentes, mismos GRANT/OWNER, misma RLS) — no se encontró
--   una diferencia de lógica que explique por sí sola un fallo exclusivo
--   de gorras.
--
--   Lo que SÍ se confirmó como un defecto real, independientemente de cuál
--   sea la causa raíz exacta: el bloque `EXCEPTION WHEN OTHERS` de
--   finalize_wompi_payment_attempt (vigente desde Fase 1,
--   20260906020000_checkout_stock_reservations_integration.sql) atrapa
--   CUALQUIER error ocurrido al crear el pedido y lo colapsa a un genérico
--   attempt_status='error', sin dejar rastro de cuál fue el error real
--   (SQLSTATE/mensaje/contexto) en ningún lugar consultable — ni en una
--   columna, ni en un RAISE WARNING con el detalle completo. Esto hace
--   IMPOSIBLE diagnosticar server-side qué fue lo que realmente falló, que
--   es exactamente el síntoma reportado: "no ocultar el error con un
--   fallback que marque simplemente el pedido como creado" ya se cumplía
--   (nunca se marca creado un pedido que no existe), pero tampoco se podía
--   ver POR QUÉ falló.
--
-- Alcance:
--   1. payment_attempts gana dos columnas nuevas, solo de diagnóstico
--      (nunca leídas por ninguna lógica de negocio, no afectan
--      idempotencia ni el flujo real): last_error (texto legible,
--      "[SQLSTATE] mensaje") y last_error_detail (JSONB con contexto/
--      detalle crudos de Postgres). Mismo criterio de "columna nunca
--      expuesta al cliente" que wompi_payload: payment_attempts sigue sin
--      RLS pública, solo accesible vía función SECURITY DEFINER o
--      service_role.
--   2. finalize_wompi_payment_attempt (CREATE OR REPLACE, misma firma):
--      el bloque EXCEPTION WHEN OTHERS ahora captura
--      GET STACKED DIAGNOSTICS (SQLSTATE, mensaje, detalle, contexto) y
--      los persiste en payment_attempts.last_error/last_error_detail
--      ANTES de marcar status='error' — así, ante el próximo fallo real
--      (de cualquier tipo de producto), un simple
--      `SELECT reference, last_error FROM payment_attempts WHERE status
--      = 'error' ORDER BY updated_at DESC LIMIT 5;` revela la causa
--      exacta sin tener que ir a buscar en los logs de Postgres. También
--      se agrega un RAISE WARNING con el mismo detalle, para que quede
--      igual visible en Database -> Logs de Supabase.
--   3. transition_stock_reservation (CREATE OR REPLACE, misma firma): se
--      envuelve el cuerpo completo en su propio BEGIN/EXCEPTION. Antes,
--      si algo dentro de esta función fallaba (ej. al tocar
--      cap_variant_stock), la excepción se propagaba silenciosamente
--      hasta el llamador sin ningún rastro de EN QUÉ línea/variante/tipo
--      de producto ocurrió — ahora se deja un RAISE WARNING con
--      SQLSTATE + mensaje + reservation_id + product_type + variant_id
--      antes de volver a lanzar la excepción (RAISE, sin argumentos,
--      re-lanza tal cual la excepción capturada) — el comportamiento
--      real no cambia en absoluto (finalize_wompi_payment_attempt sigue
--      atrapándola y revirtiendo todo igual que antes), solo se vuelve
--      diagnosticable CUÁL de las dos ramas (tshirt/cap) y CUÁL variante
--      exacta la originó.
--   4. release_expired_stock_reservations (CREATE OR REPLACE, misma
--      firma): cada llamada a transition_stock_reservation dentro del
--      loop queda envuelta en su propio BEGIN/EXCEPTION (savepoint
--      implícito) — si una reserva puntual fallara al expirar, ya NO
--      aborta el resto del lote completo (antes, un solo error ahí
--      revertía TODAS las expiraciones ya procesadas en esa misma
--      ejecución del cron, sin dejar ningún rastro tampoco). Se deja un
--      RAISE WARNING por cada fallo individual y se continúa con la
--      siguiente reserva.
--
-- No incluido a propósito:
--   - Ningún cambio de comportamiento observable para el cliente: los
--     mismos casos que antes creaban el pedido lo siguen creando igual;
--     los mismos casos que antes fallaban siguen fallando igual (mismo
--     attempt_status='error' devuelto) — la ÚNICA diferencia es que ahora
--     queda registrado POR QUÉ.
--   - No se toca prepare_wompi_payment, reserve_tshirt_variant_stock,
--     reserve_cap_variant_stock, ni ninguna tabla de Fase 1-4A más allá
--     de las dos columnas nuevas de payment_attempts.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. payment_attempts: columnas de diagnóstico
-- ============================================================
ALTER TABLE public.payment_attempts
  ADD COLUMN last_error         TEXT,
  ADD COLUMN last_error_detail  JSONB;

COMMENT ON COLUMN public.payment_attempts.last_error IS 'Diagnóstico server-side: "[SQLSTATE] mensaje" del último error real capturado al intentar finalizar este intento (crear el pedido). NULL si nunca falló. Nunca se expone al cliente (payment_attempts no tiene RLS pública) — solo para consulta directa en Supabase por un administrador/desarrollador.';
COMMENT ON COLUMN public.payment_attempts.last_error_detail IS 'Detalle/contexto crudo de Postgres (PG_EXCEPTION_DETAIL/PG_EXCEPTION_CONTEXT) del último error capturado, para diagnóstico. NULL si nunca falló.';


-- ============================================================
-- 2. finalize_wompi_payment_attempt — captura y persiste el error real
-- ============================================================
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
  -- ---- Diagnóstico (ver contexto de esta migración) ----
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
  -- pedido duplicado, ni el caller reenviará el correo de confirmación).
  IF v_attempt.status = 'approved' AND v_attempt.order_id IS NOT NULL THEN
    SELECT o.reference INTO v_order_reference FROM public.orders o WHERE o.id = v_attempt.order_id;
    RETURN QUERY SELECT v_attempt.order_id, v_order_reference, TRUE, v_attempt.status;
    RETURN;
  END IF;

  -- Idempotencia: ya se resolvió antes en un estado terminal no aprobado
  -- (reintento de Wompi del mismo evento DECLINED/VOIDED/ERROR, o el mismo
  -- APPROVED tardío reintentado tras haber quedado en stock_conflict).
  IF v_attempt.status IN ('declined', 'voided', 'error', 'stock_conflict') THEN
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
    -- Libera la reserva asociada, si existía (carrito sin camisetas/gorras
    -- -> sin reserva -> no-op). No genera movimiento de inventario.
    PERFORM public.transition_stock_reservation(sr.id, 'released')
    FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, lower(p_wompi_status);
    RETURN;
  END IF;

  IF p_wompi_status IS DISTINCT FROM 'APPROVED' THEN
    -- Estado no contemplado explícitamente por Wompi: se deja registrado
    -- (ya ocurrió arriba) pero no se procesa como aprobación. La reserva
    -- se deja tal cual (ambiguo, mismo criterio que ya usaba este branch
    -- antes de esta migración).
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
    PERFORM public.transition_stock_reservation(sr.id, 'released')
    FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    RAISE WARNING 'Monto/moneda reportado por Wompi (% %) no coincide con el intento de pago % (% %)',
      p_wompi_amount_in_cents, p_wompi_currency, p_reference, v_attempt.amount_in_cents, v_attempt.currency;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END IF;

  -- ---- Verificación de la reserva asociada (camisetas y/o gorras) ----
  -- Sin fila -> carrito sin líneas rastreadas, comportamiento sin cambios.
  -- Con fila -> DECISIÓN DE NEGOCIO DEFINITIVA (ver Fase 1/4A): una
  -- reserva que ya no está active al momento de la aprobación NO puede
  -- convertirse en pedido, así el pago haya sido aprobado.
  SELECT * INTO v_reservation FROM public.stock_reservations WHERE payment_attempt_id = v_attempt.id FOR UPDATE;

  IF FOUND THEN
    -- Self-heal: si ya pasó expires_at pero el job de expiración todavía
    -- no la marcó, se expira acá mismo (misma transacción, mismo lock) en
    -- vez de tratarla como si siguiera activa.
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
  -- promociones acá: lo que Wompi cobró de verdad es este total, fijado
  -- por la firma de integridad desde que se inició el pago.
  BEGIN
    INSERT INTO public.orders (
      profile_id, recipient_name, recipient_document_type, recipient_document_number,
      shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
      customer_name, customer_email, customer_document, customer_phone,
      subtotal, discount, newsletter_discount, newsletter_discount_percentage, shipping_cost, total, status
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

    -- Consume la reserva (si existía): descuenta on_hand y registra
    -- inventory_movements(sale) por cada línea (tshirt y/o cap). Ya
    -- validamos arriba que v_reservation.status = 'active' en este punto.
    IF v_reservation.id IS NOT NULL THEN
      PERFORM public.transition_stock_reservation(v_reservation.id, 'consumed', v_order_id);
    END IF;

    -- Se inserta en 'pending' y se actualiza a 'approved' en un segundo
    -- paso (en vez de insertar directo en 'approved') para que el UPDATE
    -- dispare payment_sync_orders_paid_at_from_payment (ver cabecera de
    -- 20260825010000_wompi_payment_rpcs.sql) — reutiliza tal cual ese
    -- trigger, sin duplicar esa lógica acá.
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
    -- Savepoint implícito del bloque BEGIN/EXCEPTION: revierte el INSERT
    -- del pedido y, con él, cualquier 'consumed' aplicado más arriba en
    -- este mismo bloque — la reserva vuelve a quedar 'active' tras el
    -- rollback. Se libera acá explícitamente en vez de dejarla activa
    -- hasta que expire sola. No se relanza la excepción (ver razón
    -- completa en 20260825010000_wompi_payment_rpcs.sql) para que este
    -- UPDATE de diagnóstico sí persista.
    --
    -- NUEVO (ver contexto de esta migración): se captura el SQLSTATE/
    -- mensaje/detalle/contexto REAL del error y se persiste en
    -- payment_attempts.last_error/last_error_detail, además de un
    -- RAISE WARNING con el mismo detalle — antes este bloque solo
    -- guardaba status='error' sin ningún rastro de la causa.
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

    RAISE WARNING 'finalize_wompi_payment_attempt: fallo creando el pedido para % (reserva %): [%] % — detail: % — context: %',
      p_reference, v_reservation.id, v_error_sqlstate, v_error_message, v_error_detail, v_error_context;

    PERFORM public.transition_stock_reservation(sr.id, 'released')
    FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END;

  RETURN QUERY SELECT v_order_id, v_order_reference, FALSE, 'approved'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.finalize_wompi_payment_attempt IS 'Única forma de convertir un payment_attempt en un pedido real (orders+order_items+payment), y solo cuando Wompi reporta APPROVED con monto/moneda coincidentes Y (si el carrito tenía camisetas/gorras) su stock_reservation sigue active y no expirada — si la reserva ya no es válida, NO se crea pedido ni se descuenta stock, payment_attempts queda en stock_conflict para revisión manual. Consume la reserva (descuenta on_hand, registra inventory_movements) al aprobar; la libera (sin descontar on_hand) si el pago falla o si la creación del pedido aborta. Ante un fallo inesperado creando el pedido, captura y persiste el error real en payment_attempts.last_error/last_error_detail (ver 20260910000000_finalize_wompi_payment_diagnostics.sql) — nunca lo oculta detrás de un status genérico. Idempotente ante reintentos/eventos duplicados de Wompi. SOLO invocable por service_role (webhook/servidor) — nunca desde el navegador.';

REVOKE ALL ON FUNCTION public.finalize_wompi_payment_attempt FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_wompi_payment_attempt TO service_role;


-- ============================================================
-- 3. transition_stock_reservation — diagnóstico + re-lanza tal cual
-- ============================================================
CREATE OR REPLACE FUNCTION public.transition_stock_reservation(
  p_reservation_id UUID,
  p_new_status     TEXT,
  p_order_id       UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status        TEXT;
  v_item          RECORD;
  v_old_on_hand   INT;
  v_new_on_hand   INT;
  -- ---- Diagnóstico (ver contexto de esta migración) ----
  -- Escalares propios (no v_item.product_type/v_item.variant_id
  -- directamente): si el loop de abajo nunca llega a ejecutar ni una
  -- vuelta (stock_reservation_items vacío para esta reserva — no debería
  -- ocurrir, pero no se asume) y el fallo ocurre en otra sentencia del
  -- bloque, v_item quedaría "not assigned" y referenciarlo en el
  -- RAISE WARNING lanzaría un segundo error que taparía el original. Con
  -- escalares normales (NULL por defecto) el diagnóstico es siempre
  -- seguro de imprimir, haya corrido el loop o no.
  v_current_product_type TEXT;
  v_current_variant_id   UUID;
  v_error_sqlstate TEXT;
  v_error_message  TEXT;
BEGIN
  IF p_new_status NOT IN ('consumed', 'released', 'expired') THEN
    RAISE EXCEPTION 'transition_stock_reservation: % no es un estado destino válido', p_new_status;
  END IF;

  -- Bloquea la reserva ANTES de decidir nada: si release_expired_stock_reservations
  -- o esta misma función (para otra reserva) están tocando esta fila al
  -- mismo tiempo, una de las dos transacciones espera acá y luego relee
  -- el estado ya actualizado — nunca ambas actúan sobre la misma reserva.
  SELECT status INTO v_status
  FROM public.stock_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND OR v_status <> 'active' THEN
    -- Idempotente: reserva inexistente o ya en estado terminal -> no-op.
    RETURN FALSE;
  END IF;

  -- NUEVO (ver contexto de esta migración): todo el procesamiento de
  -- líneas queda envuelto en su propio BEGIN/EXCEPTION — si algo falla
  -- tocando tshirt_variant_stock/cap_variant_stock/inventory_movements
  -- para una línea puntual, se deja un RAISE WARNING con el
  -- SQLSTATE/mensaje/reservation_id/product_type/variant_id exactos
  -- ANTES de re-lanzar la misma excepción tal cual (RAISE; sin
  -- argumentos) — el comportamiento real no cambia (el llamador la sigue
  -- atrapando y revirtiendo todo igual que antes), solo se vuelve
  -- diagnosticable cuál línea la originó.
  BEGIN
    -- Una reserva puede mezclar líneas de camiseta y de gorra (ver
    -- especificación Fase 4A, sección 3) — cada línea se procesa contra su
    -- propia tabla de stock según product_type, dentro del mismo loop/misma
    -- transacción.
    FOR v_item IN
      SELECT product_type, variant_id, quantity
      FROM public.stock_reservation_items
      WHERE reservation_id = p_reservation_id
    LOOP
      v_current_product_type := v_item.product_type;
      v_current_variant_id := v_item.variant_id;

      IF p_new_status = 'consumed' THEN
        -- La venta ocurre acá: on_hand SOLO baja al consumir, nunca al
        -- reservar. Se lee primero el valor actual (bloqueando la fila) para
        -- poder registrar el delta real en inventory_movements, incluso si
        -- GREATEST recorta un escenario patológico de sobreventa.
        IF v_item.product_type = 'cap' THEN
          SELECT on_hand INTO v_old_on_hand
          FROM public.cap_variant_stock
          WHERE variant_id = v_item.variant_id
          FOR UPDATE;

          IF FOUND THEN
            v_new_on_hand := GREATEST(v_old_on_hand - v_item.quantity, 0);

            UPDATE public.cap_variant_stock
            SET on_hand = v_new_on_hand,
                reserved = GREATEST(reserved - v_item.quantity, 0)
            WHERE variant_id = v_item.variant_id;

            IF p_order_id IS NOT NULL THEN
              INSERT INTO public.inventory_movements (
                variant_id, product_type, movement_type, quantity_delta, order_id, reservation_id, note
              ) VALUES (
                v_item.variant_id, 'cap', 'sale', v_new_on_hand - v_old_on_hand, p_order_id, p_reservation_id,
                CASE WHEN v_old_on_hand - v_item.quantity < 0
                  THEN 'Sobreventa: on_hand no alcanzaba para cubrir la cantidad reservada al momento de aprobar el pago'
                  ELSE NULL
                END
              );
            END IF;
          END IF;
          -- Si la variante ya no tiene fila de stock (caso extremo: se borró
          -- después de crear la reserva), no hay on_hand que descontar ni
          -- movimiento que registrar — la reserva igual se marca consumed
          -- más abajo, coherente con "el pago aprobado siempre se honra".
        ELSE
          SELECT on_hand INTO v_old_on_hand
          FROM public.tshirt_variant_stock
          WHERE variant_id = v_item.variant_id
          FOR UPDATE;

          IF FOUND THEN
            v_new_on_hand := GREATEST(v_old_on_hand - v_item.quantity, 0);

            UPDATE public.tshirt_variant_stock
            SET on_hand = v_new_on_hand,
                reserved = GREATEST(reserved - v_item.quantity, 0)
            WHERE variant_id = v_item.variant_id;

            IF p_order_id IS NOT NULL THEN
              INSERT INTO public.inventory_movements (
                variant_id, product_type, movement_type, quantity_delta, order_id, reservation_id, note
              ) VALUES (
                v_item.variant_id, 'tshirt', 'sale', v_new_on_hand - v_old_on_hand, p_order_id, p_reservation_id,
                CASE WHEN v_old_on_hand - v_item.quantity < 0
                  THEN 'Sobreventa: on_hand no alcanzaba para cubrir la cantidad reservada al momento de aprobar el pago'
                  ELSE NULL
                END
              );
            END IF;
          END IF;
        END IF;
      ELSE
        -- released / expired: la unidad nunca salió de on_hand (nunca se
        -- vendió), solo deja de estar bloqueada. Sin inventory_movements.
        IF v_item.product_type = 'cap' THEN
          UPDATE public.cap_variant_stock
          SET reserved = GREATEST(reserved - v_item.quantity, 0)
          WHERE variant_id = v_item.variant_id;
        ELSE
          UPDATE public.tshirt_variant_stock
          SET reserved = GREATEST(reserved - v_item.quantity, 0)
          WHERE variant_id = v_item.variant_id;
        END IF;
      END IF;
    END LOOP;

    UPDATE public.stock_reservations
    SET status = p_new_status
    WHERE id = p_reservation_id;
  EXCEPTION WHEN OTHERS THEN
    GET STACKED DIAGNOSTICS
      v_error_sqlstate = RETURNED_SQLSTATE,
      v_error_message = MESSAGE_TEXT;

    RAISE WARNING 'transition_stock_reservation: fallo procesando reserva % (destino=%, línea product_type=%, variant_id=%): [%] %',
      p_reservation_id, p_new_status, v_current_product_type, v_current_variant_id, v_error_sqlstate, v_error_message;

    RAISE;
  END;

  RETURN TRUE;
END;
$$;

COMMENT ON FUNCTION public.transition_stock_reservation IS 'Única función que mueve una stock_reservations fuera de active y que toca tshirt_variant_stock/cap_variant_stock.reserved/on_hand por una reserva. Idempotente (no-op si la reserva ya no está active). Procesa cada línea según su product_type (tshirt/cap) — una misma reserva puede mezclar ambos. consumed descuenta on_hand y registra inventory_movements(sale); released/expired solo liberan reserved. Ante cualquier fallo procesando una línea, deja un RAISE WARNING con SQLSTATE/mensaje/reservation_id/product_type/variant_id antes de volver a lanzar la misma excepción tal cual (comportamiento real sin cambios, solo diagnosticable). Llamada desde finalize_wompi_payment_attempt y release_expired_stock_reservations.';

REVOKE ALL ON FUNCTION public.transition_stock_reservation FROM PUBLIC;


-- ============================================================
-- 4. release_expired_stock_reservations — una reserva fallida no aborta
--    el resto del lote
-- ============================================================
CREATE OR REPLACE FUNCTION public.release_expired_stock_reservations()
RETURNS TABLE (released_reservation_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reservation_id UUID;
  v_error_sqlstate TEXT;
  v_error_message  TEXT;
BEGIN
  FOR v_reservation_id IN
    SELECT id
    FROM public.stock_reservations
    WHERE status = 'active' AND expires_at < NOW()
    -- SKIP LOCKED: si otra transacción (ej. finalize_wompi_payment_attempt
    -- procesando un webhook justo en este instante) ya tiene esta fila
    -- bloqueada, se omite en esta pasada en vez de esperar — se procesará
    -- en la siguiente ejecución del job si sigue expirada y activa.
    FOR UPDATE SKIP LOCKED
  LOOP
    -- NUEVO (ver contexto de esta migración): cada reserva se procesa en
    -- su propio BEGIN/EXCEPTION (savepoint implícito) — si una falla, NO
    -- revierte las expiraciones de otras reservas ya procesadas en esta
    -- misma ejecución del job. Antes, un solo error en cualquier reserva
    -- del lote abortaba la transacción completa, deshaciendo todo el
    -- trabajo ya hecho, sin dejar ningún rastro.
    BEGIN
      IF public.transition_stock_reservation(v_reservation_id, 'expired') THEN
        released_reservation_id := v_reservation_id;
        RETURN NEXT;
      END IF;
    EXCEPTION WHEN OTHERS THEN
      GET STACKED DIAGNOSTICS
        v_error_sqlstate = RETURNED_SQLSTATE,
        v_error_message = MESSAGE_TEXT;
      RAISE WARNING 'release_expired_stock_reservations: fallo expirando la reserva % (se continúa con el resto del lote): [%] %',
        v_reservation_id, v_error_sqlstate, v_error_message;
    END;
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.release_expired_stock_reservations IS 'Libera todas las stock_reservations activas cuyo expires_at ya pasó. Segura ante ejecución concurrente/repetida (SKIP LOCKED + transition_stock_reservation idempotente). Cada reserva se procesa en su propio savepoint: si una falla, se registra con RAISE WARNING y se continúa con el resto del lote (no se revierte lo ya expirado). Sin scheduler propio: pensada para invocarse periódicamente desde pg_cron (si se habilita en este proyecto Supabase) o cualquier job de backend.';

REVOKE ALL ON FUNCTION public.release_expired_stock_reservations FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_expired_stock_reservations TO service_role;

COMMIT;
