-- ============================================================
-- Migration: finalize_wompi_payment_attempt — recuperación segura tras un
-- fallo interno, y el hallazgo real de por qué "Wompi aprueba pero el
-- pedido nunca se crea" quedaba así para siempre (no solo por un rato)
-- ============================================================
-- Contexto:
--   Continuación de la auditoría de 20260910000000 (que agregó
--   last_error/last_error_detail pero NO cambió ningún comportamiento).
--   Esta vez la auditoría fue más allá de comparar tshirt vs cap línea por
--   línea (siguen siendo estructuralmente simétricas, ninguna diferencia
--   de esquema/constraint/RLS/trigger nueva encontrada ahí) y se centró en
--   qué pasa DESPUÉS de que algo falla dentro del bloque de creación del
--   pedido — independientemente de cuál sea la causa exacta de ESE primer
--   fallo (que puede ser cualquier cosa: una condición de carrera con el
--   índice único del descuento Newsletter, un valor inesperado en el
--   snapshot, cualquier error real que hoy termina en el EXCEPTION WHEN
--   OTHERS de finalize_wompi_payment_attempt).
--
--   Se encontraron DOS defectos reales, independientes de la causa raíz
--   de ese primer fallo, que entre los dos explican POR QUÉ el reporte
--   dice "el pedido no se creó" de forma PERMANENTE en vez de solo una
--   vez:
--
--   DEFECTO 1 — 'error' es tratado como estado terminal.
--     La guarda de idempotencia al inicio de la función siempre trató
--     'error' exactamente igual que 'declined'/'voided' (todos en la
--     misma lista IN (...) que corta la ejecución con
--     already_processed=TRUE sin volver a intentar nada). Pero a
--     diferencia de declined/voided (decisiones FINALES de Wompi: Wompi
--     ya dijo que no, reintentar no cambia nada) o de stock_conflict
--     (decisión de negocio deliberada: la reserva ya no es válida), un
--     'error' es "algo interno falló creando el pedido" — puede ser
--     perfectamente transitorio. Tratarlo como terminal significa que,
--     una vez que un intento cae en 'error' una sola vez, NUNCA MÁS
--     puede convertirse en pedido, así Wompi haya aprobado el cobro de
--     verdad y así la causa del primer fallo haya sido pasajera.
--
--   DEFECTO 2 — nada vuelve a llamar finalize_wompi_payment_attempt para
--   un intento que ya no está 'pending'.
--     Aunque se arreglara el Defecto 1, hace falta que ALGO dispare un
--     segundo intento. Se auditó cada caller real:
--       - El webhook (app/api/payments/wompi/events/route.ts) responde
--         200 a Wompi de inmediato (antes de procesar, vía next/server
--         `after()`) — desde la perspectiva de Wompi el webhook YA
--         tuvo éxito, así que Wompi no tiene motivo para reintentar la
--         entrega del evento.
--       - La página de retorno (getWompiReturnStatusAction, en
--         lib/actions/wompi_payment_actions.ts) es el único otro
--         disparador — pero SOLO reintentaba cuando
--         `status.status === 'pending'` exacto. Un intento que ya cayó
--         en 'error' deja de ser 'pending', así que esta página TAMPOCO
--         lo reintentaba nunca — el cliente ve el error para siempre, sin
--         que absolutamente nada en el sistema vuelva a intentarlo, así
--         Wompi haya aprobado el cobro real.
--     Este Defecto 2 se corrigió en TypeScript (lib/actions/wompi_payment_actions.ts,
--     mismo commit que esta migración) — ver ese archivo. Esta migración
--     es la mitad de Postgres: sin el Defecto 1 arreglado acá, el arreglo
--     de TypeScript sería inútil (llamaría de nuevo a la función, que
--     seguiría cortando de inmediato por ser 'error').
--
--   DEFECTO 3 (bonus, encontrado en la misma pasada) — el propio
--   EXCEPTION WHEN OTHERS de finalize_wompi_payment_attempt libera la
--   reserva INCONDICIONALMENTE apenas algo falla creando el pedido. Esto
--   significa que, aunque se arreglen los Defectos 1 y 2, un reintento
--   JAMÁS podría completar el pedido con la reserva original: para cuando
--   alguien reintenta, la reserva ya está 'released' (un estado terminal
--   de la máquina de estados de stock_reservations, nunca vuelve a
--   'active') — todo reintento caería en stock_conflict en vez de crear
--   el pedido de verdad, incluso si la causa del primer fallo era
--   perfectamente transitoria y ya no está presente. Se cambia: la
--   liberación INMEDIATA de la reserva se mantiene EXACTAMENTE igual para
--   los casos donde SÍ es una decisión final (DECLINED/VOIDED/ERROR de
--   Wompi, y desajuste de monto/moneda — ninguno de los dos cambia con
--   una reintentada), pero se ELIMINA del caso "fallo interno inesperado
--   creando el pedido": ahí la reserva se deja tal cual (sigue 'active'
--   si no ha expirado) para que un reintento posterior, dentro de la
--   ventana de TTL ya existente (stock_reservation_settings.reservation_minutes,
--   15 min por defecto), pueda completar el pedido de verdad con la
--   MISMA reserva. Si nadie reintenta a tiempo o el reintento vuelve a
--   fallar hasta que la reserva expira, el mecanismo de auto-sanación que
--   YA EXISTE (self-heal de expires_at dentro de esta misma función, más
--   release_expired_stock_reservations por cron) la lleva a
--   'expired' de forma normal, y CUALQUIER intento posterior cae
--   correctamente en 'stock_conflict' — ningún caso nuevo, es el mismo
--   camino que ya existía para una reserva vencida.
--
--   Adicionalmente (lo que pedía explícitamente el requisito de "revisar
--   la migración anterior antes de aplicarla"): las OTRAS dos llamadas a
--   `PERFORM transition_stock_reservation(..., 'released')` que sí siguen
--   siendo liberación inmediata correcta (DECLINED/VOIDED/ERROR de Wompi,
--   y desajuste de monto/moneda) quedan protegidas con su propio
--   BEGIN/EXCEPTION: si liberar la reserva fallara por cualquier motivo,
--   ya NO se propaga sin capturar hacia el llamador (lo que haría
--   rollback de TODA la transacción de esta llamada, incluido el UPDATE
--   de payment_attempts.status que ya se había aplicado un par de líneas
--   antes, dejando el intento sin ningún rastro y la función lanzando un
--   error genérico al webhook/TypeScript) — en vez de eso, se deja un
--   RAISE WARNING y se continúa: el status ya escrito sobrevive siempre.
--
-- Alcance:
--   1. finalize_wompi_payment_attempt (CREATE OR REPLACE, misma firma):
--      - La guarda de idempotencia inicial ya NO incluye 'error' (solo
--        'declined', 'voided', 'stock_conflict' siguen cortando de
--        inmediato con already_processed=TRUE).
--      - Los dos releases "inmediatos" que siguen siendo correctos
--        (DECLINED/VOIDED/ERROR de Wompi; desajuste de monto/moneda)
--        quedan envueltos en su propio BEGIN/EXCEPTION defensivo.
--      - El EXCEPTION WHEN OTHERS del bloque de creación del pedido ya
--        NO libera la reserva — la deja como está (sigue 'active' si no
--        expiró), para que un reintento posterior pueda recuperarse.
--        Sigue capturando y persistiendo GET STACKED DIAGNOSTICS
--        (comportamiento de 20260910000000, sin cambios ahí).
--   2. transition_stock_reservation / release_expired_stock_reservations:
--      SIN CAMBIOS — ya quedaron con su propio diagnóstico interno en
--      20260910000000 y no tienen ninguna relación con estos tres
--      defectos.
--   3. Ningún cambio de esquema (tablas/constraints/RLS intactas).
--
-- Garantías que se mantienen (sin excepción, verificadas en la prueba
-- SQL de la sección 6 de la especificación, ver
-- supabase/manual_verification/cap_stock_phase4.sql):
--   - order_id ya seteado -> NUNCA se crea otro pedido (el primer check
--     de la función, sin cambios, sigue siendo la única puerta).
--   - Nunca se duplica payment ni inventory_movements: el INSERT de
--     orders/order_items/payment y la consumición de la reserva siguen
--     siendo un único bloque atómico (savepoint implícito) que solo se
--     ejecuta una vez por reintento, y solo persiste si termina sin
--     excepción.
--   - Nunca se descuenta stock dos veces: on_hand solo baja dentro de
--     transition_stock_reservation(..., 'consumed', ...), que sigue
--     siendo idempotente (no-op si la reserva ya no está 'active') — un
--     reintento exitoso solo puede ocurrir UNA vez porque, apenas
--     consumida, la reserva deja de estar 'active' para siempre.
--   - Camisetas: CERO cambio de comportamiento observable en la práctica
--     (nunca entran en 'error' hoy, según el reporte) — el único cambio
--     real es que, SI alguna vez le pasara lo mismo a una camiseta, ahora
--     también podría recuperarse en vez de quedar rota para siempre.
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
  -- ---- Diagnóstico (ver 20260910000000, sin cambios en este bloque) ----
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

  -- Idempotencia: ya se resolvió antes en un estado REALMENTE terminal.
  -- 'error' ya NO está en esta lista (ver cabecera de esta migración,
  -- Defecto 1): a diferencia de declined/voided (decisión final de
  -- Wompi) y stock_conflict (la reserva ya no es válida, decisión de
  -- negocio deliberada), 'error' significa "algo interno falló creando
  -- el pedido" — puede ser transitorio, así que un reintento con
  -- APPROVED debe volver a intentarlo de verdad, no cortar acá.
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
    -- Libera la reserva asociada, si existía — decisión FINAL de Wompi,
    -- un reintento nunca la revierte, así que liberar de inmediato sigue
    -- siendo correcto (sin cambios de comportamiento acá). Protegido
    -- (NUEVO, ver Defecto 3/hardening en la cabecera): si liberar
    -- fallara por cualquier motivo, no debe tapar ni revertir el UPDATE
    -- de status ya aplicado arriba ni lanzar un error genérico sin
    -- capturar al llamador.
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
    -- Estado no contemplado explícitamente por Wompi: se deja registrado
    -- (ya ocurrió arriba) pero no se procesa como aprobación. La reserva
    -- se deja tal cual (ambiguo, sin cambios de comportamiento acá).
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, v_attempt.status;
    RETURN;
  END IF;

  -- APPROVED: el monto/moneda que Wompi reporta como cobrado debe
  -- coincidir EXACTAMENTE con lo que se le pidió cobrar al iniciar el
  -- checkout (ver prepare_wompi_payment) — nunca se confía en un monto
  -- distinto, así haya llegado con una firma válida. Un desajuste es
  -- permanente (el total ya quedó fijo desde prepare_wompi_payment): un
  -- reintento nunca lo arregla, así que liberar de inmediato sigue siendo
  -- correcto acá también.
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
  -- Sin fila -> carrito sin líneas rastreadas, comportamiento sin cambios.
  -- Con fila -> DECISIÓN DE NEGOCIO DEFINITIVA (ver Fase 1/4A): una
  -- reserva que ya no está active al momento de la aprobación NO puede
  -- convertirse en pedido, así el pago haya sido aprobado. Esto también
  -- es lo que hace terminal a un reintento tras un fallo interno UNA VEZ
  -- que la reserva ya expiró: cae acá, no en el bloque de más abajo.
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
    -- rollback (si es que había llegado a marcarse 'consumed', cosa que
    -- de todas formas requeriría que este mismo bloque hubiera llegado
    -- hasta ahí sin fallar antes).
    --
    -- CAMBIO (ver Defecto 3 en la cabecera de esta migración): a
    -- diferencia de los otros dos releases de esta función (que SÍ siguen
    -- liberando de inmediato, correcto para decisiones finales), acá YA
    -- NO se llama a transition_stock_reservation(...,'released'). Un
    -- fallo en ESTE bloque específico es "algo interno inesperado", no
    -- una decisión de negocio — dejar la reserva 'active' (si sigue
    -- dentro de su TTL) permite que un reintento posterior (ver
    -- lib/actions/wompi_payment_actions.ts, que ahora sí vuelve a llamar
    -- esta función cuando el status es 'error') pueda completar el
    -- pedido de verdad con la MISMA reserva. Si nadie reintenta a tiempo
    -- o el reintento vuelve a fallar hasta que expira, el self-heal de
    -- expires_at más arriba en esta misma función (o
    -- release_expired_stock_reservations por cron) la lleva a 'expired'
    -- de la forma normal, y cualquier intento posterior cae en
    -- stock_conflict como ya hacía antes para una reserva vencida — no
    -- se introduce ningún caso nuevo de "stock reservado para siempre":
    -- el mismo TTL que ya limitaba cuánto dura una reserva sigue
    -- limitando cuánto puede tardar un reintento en darse por vencido.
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

COMMENT ON FUNCTION public.finalize_wompi_payment_attempt IS 'Única forma de convertir un payment_attempt en un pedido real (orders+order_items+payment), y solo cuando Wompi reporta APPROVED con monto/moneda coincidentes Y (si el carrito tenía camisetas/gorras) su stock_reservation sigue active y no expirada. Idempotente ante reintentos/eventos duplicados de Wompi: order_id ya seteado nunca crea otro pedido. A diferencia de declined/voided/stock_conflict (terminales reales), un intento en status=error NO es terminal: un reintento con APPROVED vuelve a intentar la creación del pedido de verdad (recuperación segura tras un fallo interno transitorio, ver 20260911000000) — su reserva de stock NO se libera al fallar (a diferencia de declined/voided/desajuste de monto, que sí liberan de inmediato por ser decisiones finales), se deja activa hasta su TTL normal para que ese reintento pueda usarla. Captura y persiste el error real en payment_attempts.last_error/last_error_detail ante cualquier fallo inesperado. SOLO invocable por service_role (webhook/servidor) — nunca desde el navegador.';

REVOKE ALL ON FUNCTION public.finalize_wompi_payment_attempt FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_wompi_payment_attempt TO service_role;

COMMIT;
