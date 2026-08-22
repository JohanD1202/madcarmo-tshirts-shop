-- ============================================================
-- Migration: reservas de stock integradas al checkout de Wompi (Fase 1)
-- ============================================================
-- Contexto:
--   Última pieza de la Fase 1 de STOCK: conecta la infraestructura de
--   20260906000000/20260906010000 con el flujo REAL y vigente de
--   checkout (prepare_wompi_payment / finalize_wompi_payment_attempt —
--   create_checkout_order sigue muerta, sin uso, no se toca). Mismas
--   firmas exactas en ambas funciones: CERO cambios requeridos en el
--   cliente/TypeScript.
--
-- 1. prepare_wompi_payment
--    Por cada item con product_type = 'tshirt', además de resolver
--    precio/color/talla (sin cambios ahí), intenta reservar stock de
--    forma atómica (reserve_tshirt_variant_stock). Si CUALQUIER línea no
--    alcanza a reservarse, se aborta la función completa con
--    RAISE EXCEPTION — Postgres revierte automáticamente todas las
--    reservas parciales ya aplicadas a items anteriores del mismo
--    carrito en esta misma transacción (nunca queda una reserva parcial:
--    "M Negro reservado, L Blanco error" es imposible). Gorras y combos
--    no participan de esto (sin cambio de comportamiento para ellos).
--
--    Si al menos un item de camiseta se reservó, se crean
--    stock_reservations + stock_reservation_items en la misma
--    transacción que payment_attempts, usando
--    stock_reservation_settings.reservation_minutes como único origen
--    del TTL. Si el carrito no tiene ninguna camiseta (solo gorras/
--    combos), no se crea ninguna reserva — payment_attempts se comporta
--    exactamente como hoy.
--
-- 2. finalize_wompi_payment_attempt
--    APPROVED: antes de crear el pedido, se bloquea (FOR UPDATE, vía
--    transition_stock_reservation) la stock_reservations asociada, si
--    existe. Caso normal (reserva active y no expirada): se crea el
--    pedido como hoy y, ya con order_id, se consume la reserva
--    (transition_stock_reservation ..., 'consumed', v_order_id), que
--    descuenta on_hand y registra inventory_movements.
--
--    Caso excepcional — DECISIÓN DE NEGOCIO DEFINITIVA (ver sección 15
--    de la especificación aprobada): si la reserva ya no está en
--    'active' (fue released/expired), o si expiró por tiempo pero el job
--    de expiración todavía no la marcó (self-healing: se expira acá
--    mismo antes de decidir), Wompi aprobó el pago pero la mercancía ya
--    no está garantizada. En ese caso:
--      - NO se crea ningún pedido.
--      - NO se descuenta inventario.
--      - NO se marca la reserva como consumed.
--      - payment_attempts.status pasa a 'stock_conflict' (nuevo valor,
--        ver ALTER más abajo), distinguible de 'error' (que ya
--        significaba "monto/moneda no coincide") para que quede
--        trazable qué pasó exactamente.
--      - Idempotente: reintentos posteriores del mismo webhook ven
--        status='stock_conflict' (ahora incluido en la lista de estados
--        terminales) y retornan already_processed=TRUE sin repetir nada.
--      - El dinero ya cobrado por Wompi para este caso queda pendiente
--        de un tratamiento de reembolso/conciliación manual que esta
--        fase NO implementa (ver especificación) — payment_attempts
--        conserva el wompi_transaction_id/wompi_payload para poder
--        rastrearlo.
--
--    DECLINED/VOIDED/ERROR y el desajuste de monto/moneda: se libera la
--    reserva asociada (si existe) además del comportamiento ya existente
--    — reserved vuelve a bajar, sin generar ningún movimiento de
--    inventario (la unidad nunca salió de on_hand).
--
--    El bloque EXCEPTION WHEN OTHERS (fallo inesperado creando el
--    pedido): el rollback implícito del savepoint ya revierte cualquier
--    'consumed' aplicado dentro de ese mismo bloque, dejando la reserva
--    de nuevo en 'active' — se libera explícitamente ahí mismo en vez de
--    dejarla activa hasta que expire sola.
--
-- 3. payment_attempts.status admite 'stock_conflict'
--    Único cambio de esquema en esta migración: se agrega un valor al
--    CHECK existente (buscado dinámicamente por columna, mismo mecanismo
--    que ya usó 20260823000000_order_status_flow_and_tracking.sql para
--    orders.status, en vez de asumir el nombre exacto del constraint).
-- ============================================================

BEGIN;

-- ============================================================
-- 1. payment_attempts.status admite 'stock_conflict'
-- ============================================================
DO $$
DECLARE
  r RECORD;
  status_attnum SMALLINT;
BEGIN
  SELECT attnum INTO status_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.payment_attempts'::regclass AND attname = 'status' AND NOT attisdropped;

  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.payment_attempts'::regclass
      AND con.contype = 'c'
      AND status_attnum = ANY (con.conkey)
  LOOP
    EXECUTE format('ALTER TABLE public.payment_attempts DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.payment_attempts
  ADD CONSTRAINT payment_attempts_status_check
  CHECK (status IN ('pending', 'approved', 'declined', 'voided', 'error', 'stock_conflict'));

COMMENT ON COLUMN public.payment_attempts.status IS 'Estado propio del intento de pago. stock_conflict (nuevo, ver 20260906020000): Wompi aprobó el pago pero la stock_reservation asociada ya no estaba active (expiró/se liberó) al momento de confirmar — no se crea pedido ni se descuenta inventario, requiere revisión manual del dinero cobrado. Distinto de error (desajuste de monto/moneda o fallo inesperado creando el pedido).';


-- ============================================================
-- 2. prepare_wompi_payment — agrega reserva de stock para items 'tshirt'
-- ============================================================
CREATE OR REPLACE FUNCTION public.prepare_wompi_payment(
  p_recipient_name             TEXT,
  p_recipient_document_type    TEXT,
  p_recipient_document_number  TEXT,
  p_shipping_department        TEXT,
  p_shipping_city              TEXT,
  p_shipping_address           TEXT,
  p_shipping_neighborhood      TEXT,
  p_shipping_complement        TEXT,
  p_shipping_notes             TEXT,
  p_shipping_phone             TEXT,
  p_customer_name              TEXT,
  p_customer_email             TEXT,
  p_customer_document          TEXT,
  p_customer_phone             TEXT,
  p_items                      JSONB
)
RETURNS TABLE (attempt_id UUID, reference TEXT, amount_in_cents BIGINT, currency CHAR(3))
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id                 UUID := auth.uid(); -- NULL para invitados; jamás un parámetro recibido del cliente
  v_customer_email              TEXT := NULLIF(TRIM(p_customer_email), '');
  v_email_lower                 TEXT;
  v_reference                   TEXT;
  v_attempt_id                  UUID;
  v_item                        JSONB;
  v_priced_items                JSONB := '[]'::jsonb;
  v_item_product_id             UUID;
  v_item_product_type            TEXT;
  v_item_variant_id             UUID;
  v_item_quantity                INT;
  v_item_base_price              NUMERIC;
  v_item_reference                TEXT;
  v_item_color                    TEXT;
  v_item_size                     TEXT;
  v_item_size_input                TEXT;
  v_item_discounted_price          NUMERIC; -- NULL si ninguna promoción de precio le aplica ahora
  v_item_final_price               NUMERIC;
  v_combo_has_sizes                BOOLEAN;
  v_newsletter_confirmed           BOOLEAN;
  v_already_purchased              BOOLEAN;
  v_newsletter_pct                 SMALLINT;
  v_newsletter_eligible            BOOLEAN;
  v_subtotal_total                 NUMERIC := 0; -- SUM(precio_base * qty) real
  v_promo_discount_total           NUMERIC := 0; -- SUM((base - final) * qty) real
  v_newsletter_discount_total      NUMERIC := 0;
  v_newsletter_applied_pct         SMALLINT;
  v_shipping_cost                  NUMERIC := 0; -- sin lógica de envío todavía, igual que create_checkout_order
  v_final_total                    NUMERIC;
  v_checkout_payload               JSONB;
  -- ---- Reservas de stock (solo camisetas, ver contexto arriba) ----
  v_reservation_items              JSONB := '[]'::jsonb;
  v_reservation_id                 UUID;
  v_reservation_minutes            INT;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  IF v_customer_email IS NULL THEN
    RAISE EXCEPTION 'El correo del comprador es requerido';
  END IF;

  v_email_lower := lower(v_customer_email);

  -- ---- Elegibilidad Newsletter (sin cambios) ----
  SELECT EXISTS (
    SELECT 1 FROM public.newsletter_subscribers
    WHERE lower(email) = v_email_lower AND status = 'confirmed'
  ) INTO v_newsletter_confirmed;

  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE lower(trim(o.customer_email)) = v_email_lower AND o.paid_at IS NOT NULL
  ) INTO v_already_purchased;

  SELECT discount_percentage INTO v_newsletter_pct FROM public.newsletter_settings WHERE newsletter_settings.id = 1;

  v_newsletter_eligible := v_newsletter_confirmed AND NOT v_already_purchased;

  -- ---- Reconstrucción del precio real, item por item ----
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := (v_item->>'product_id')::UUID;
    v_item_product_type := COALESCE(v_item->>'product_type', 'tshirt');
    v_item_variant_id := (v_item->>'variant_id')::UUID;
    v_item_quantity := (v_item->>'quantity')::INT;

    IF v_item_product_id IS NULL OR v_item_variant_id IS NULL THEN
      RAISE EXCEPTION 'Uno de los productos del carrito es inválido';
    END IF;

    IF v_item_quantity IS NULL OR v_item_quantity <= 0 THEN
      RAISE EXCEPTION 'La cantidad de uno de los productos del carrito no es válida';
    END IF;

    IF v_item_product_type = 'combo' THEN
      SELECT combo.price, combo.reference INTO v_item_base_price, v_item_reference
      FROM public.combo
      WHERE combo.id = v_item_product_id;

      IF v_item_base_price IS NULL THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      -- Un Combo no tiene color (ver comentario de cabecera).
      v_item_color := NULL;

      v_item_size_input := v_item->>'size';

      SELECT EXISTS (
        SELECT 1 FROM public.combo_sizes cs WHERE cs.combo_id = v_item_product_id
      ) INTO v_combo_has_sizes;

      IF v_combo_has_sizes THEN
        -- El combo incluye camisetas: la talla enviada debe ser una de las
        -- configuradas para este combo (combo_sizes), igual criterio que
        -- "la variante debe existir y pertenecer al producto" en tshirt/cap.
        SELECT cs.size INTO v_item_size
        FROM public.combo_sizes cs
        WHERE cs.combo_id = v_item_product_id AND cs.size = v_item_size_input;

        IF v_item_size IS NULL THEN
          RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
        END IF;
      ELSE
        -- Combo sin camisetas (solo gorras): no hay talla que elegir, mismo
        -- sentinel 'U' que ya usa Gorras (CapSize) para "nada que elegir".
        v_item_size := COALESCE(NULLIF(v_item_size_input, ''), 'U');
      END IF;

      -- Combos no participan de promociones en este alcance (mismo criterio
      -- y mismo motivo que la rama 'cap': promotion_products no resuelve
      -- descuentos de Combo en el checkout todavía) — precio final = precio
      -- base siempre.
      v_item_discounted_price := NULL;
      -- Combos no participan de stock en esta fase (ver especificación
      -- aprobada, sección 24): sin reserva, sin cambio de comportamiento.
    ELSIF v_item_product_type = 'cap' THEN
      SELECT cap.price, cap.reference, cap.color INTO v_item_base_price, v_item_reference, v_item_color
      FROM public.cap
      WHERE cap.id = v_item_product_id;

      IF v_item_base_price IS NULL THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      SELECT variant.size INTO v_item_size
      FROM public.cap_variants variant
      WHERE variant.id = v_item_variant_id AND variant.cap_id = v_item_product_id;

      IF v_item_size IS NULL THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

      -- Gorras no participan de promociones en este alcance
      -- (promotion_products no tiene columna cap_id): precio final =
      -- precio base siempre. Se fija a NULL explícito (no queda el
      -- valor de una iteración previa del loop, a diferencia del SELECT
      -- MIN(...) de la rama tshirt, que siempre devuelve una fila).
      v_item_discounted_price := NULL;
      -- Gorras tampoco participan de stock en esta fase (ver
      -- especificación aprobada, sección 23): sin reserva, sin cambio de
      -- comportamiento.
    ELSE
      SELECT tshirt.price, tshirt.reference INTO v_item_base_price, v_item_reference
      FROM public.tshirt
      WHERE tshirt.id = v_item_product_id;

      IF v_item_base_price IS NULL THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      SELECT variant.color, variant.size INTO v_item_color, v_item_size
      FROM public.tshirt_variants variant
      WHERE variant.id = v_item_variant_id AND variant.tshirt_id = v_item_product_id;

      IF v_item_color IS NULL THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

      SELECT MIN(
        CASE pr.discount_type
          WHEN 'percentage'   THEN GREATEST(v_item_base_price - (v_item_base_price * pr.discount_value / 100.0), 0)
          WHEN 'fixed_amount' THEN GREATEST(v_item_base_price - pr.discount_value, 0)
        END
      ) INTO v_item_discounted_price
      FROM public.promotion_products pp
      JOIN public.promotions pr ON pr.id = pp.promotion_id
      WHERE pr.active
        AND pr.discount_type IN ('percentage', 'fixed_amount')
        AND (pr.starts_at IS NULL OR pr.starts_at <= NOW())
        AND (pr.ends_at IS NULL OR pr.ends_at >= NOW())
        AND (
          pp.tshirt_id = v_item_product_id
          OR pp.category_id IN (SELECT category_id FROM public.tshirt_categories WHERE tshirt_id = v_item_product_id)
          OR pp.tag_id IN (SELECT tag_id FROM public.tshirt_tags WHERE tshirt_id = v_item_product_id)
          OR pp.gender_id IN (SELECT gender_id FROM public.tshirt_genders WHERE tshirt_id = v_item_product_id)
        );

      -- ---- Reserva atómica de stock (solo camisetas) ----
      -- Si falla, aborta TODA la función: Postgres revierte automáticamente
      -- cualquier reserva ya aplicada a items anteriores de este mismo
      -- carrito, en la misma transacción — nunca queda una reserva parcial.
      IF NOT public.reserve_tshirt_variant_stock(v_item_variant_id, v_item_quantity) THEN
        RAISE EXCEPTION 'No hay suficiente stock disponible para uno de los productos del carrito';
      END IF;

      v_reservation_items := v_reservation_items || jsonb_build_array(jsonb_build_object(
        'variant_id', v_item_variant_id,
        'quantity', v_item_quantity
      ));
    END IF;

    v_item_final_price := COALESCE(v_item_discounted_price, v_item_base_price);

    v_subtotal_total := v_subtotal_total + (v_item_base_price * v_item_quantity);
    v_promo_discount_total := v_promo_discount_total + ((v_item_base_price - v_item_final_price) * v_item_quantity);

    IF v_newsletter_eligible AND v_newsletter_pct IS NOT NULL AND v_item_discounted_price IS NULL THEN
      v_newsletter_discount_total := v_newsletter_discount_total
        + ROUND(v_item_base_price * v_item_quantity * v_newsletter_pct / 100.0, 2);
    END IF;

    v_priced_items := v_priced_items || jsonb_build_array(jsonb_build_object(
      'variant_id', v_item_variant_id,
      'product_id', v_item_product_id,
      'product_type', v_item_product_type,
      'quantity', v_item_quantity,
      'unit_price', v_item_final_price,
      'product_name', v_item->>'product_name',
      'color', v_item_color,
      'size', v_item_size,
      'image_url', v_item->>'image_url',
      'product_reference', v_item_reference
    ));
  END LOOP;

  v_newsletter_applied_pct := CASE WHEN v_newsletter_discount_total > 0 THEN v_newsletter_pct END;

  v_final_total := GREATEST(v_subtotal_total - v_promo_discount_total - v_newsletter_discount_total, 0) + v_shipping_cost;

  -- No secuencial a propósito (ver comentario de la tabla): identifica el
  -- intento en la URL pública de retorno. gen_random_uuid(): built-in de
  -- pg_catalog, sin dependencia de extensiones (ver
  -- 20260903000000_fix_prepare_wompi_payment_uuid_search_path.sql).
  v_reference := 'PAY-' || REPLACE(gen_random_uuid()::text, '-', '');

  v_checkout_payload := jsonb_build_object(
    'recipient_name', p_recipient_name,
    'recipient_document_type', NULLIF(p_recipient_document_type, ''),
    'recipient_document_number', NULLIF(p_recipient_document_number, ''),
    'shipping_department', p_shipping_department,
    'shipping_city', p_shipping_city,
    'shipping_address', p_shipping_address,
    'shipping_neighborhood', p_shipping_neighborhood,
    'shipping_complement', NULLIF(p_shipping_complement, ''),
    'shipping_notes', NULLIF(p_shipping_notes, ''),
    'shipping_phone', p_shipping_phone,
    'customer_name', p_customer_name,
    'customer_email', v_customer_email,
    'customer_document', p_customer_document,
    'customer_phone', p_customer_phone,
    'subtotal', v_subtotal_total,
    'discount', v_promo_discount_total,
    'newsletter_discount', v_newsletter_discount_total,
    'newsletter_discount_percentage', v_newsletter_applied_pct,
    'shipping_cost', v_shipping_cost,
    'total', v_final_total,
    'items', v_priced_items
  );

  INSERT INTO public.payment_attempts (reference, profile_id, checkout_payload, amount_in_cents, currency, status)
  VALUES (v_reference, v_profile_id, v_checkout_payload, ROUND(v_final_total * 100)::BIGINT, 'COP', 'pending')
  RETURNING id INTO v_attempt_id;

  -- ---- Crear la reserva (solo si el carrito tenía al menos un item de
  -- camiseta con reserva aplicada) ----
  IF jsonb_array_length(v_reservation_items) > 0 THEN
    SELECT reservation_minutes INTO v_reservation_minutes
    FROM public.stock_reservation_settings WHERE id = 1;

    INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
    VALUES (v_attempt_id, 'active', NOW() + (COALESCE(v_reservation_minutes, 15) || ' minutes')::INTERVAL)
    RETURNING id INTO v_reservation_id;

    INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity)
    SELECT v_reservation_id, 'tshirt', (item->>'variant_id')::UUID, (item->>'quantity')::INT
    FROM jsonb_array_elements(v_reservation_items) AS item;
  END IF;

  RETURN QUERY SELECT v_attempt_id, v_reference, ROUND(v_final_total * 100)::BIGINT, 'COP'::CHAR(3);
END;
$$;

COMMENT ON FUNCTION public.prepare_wompi_payment IS 'Punto de entrada del checkout: recalcula el precio real server-side (tshirt, cap o combo según product_type) y guarda un snapshot ya preciado en payment_attempts. Para items de camiseta, reserva stock atómicamente (reserve_tshirt_variant_stock) y crea stock_reservations/stock_reservation_items en la misma transacción — si cualquier línea no alcanza a reservarse, aborta toda la función y Postgres revierte cualquier reserva parcial. Gorras y combos no participan de stock ni de promociones en este alcance. NO crea ningún pedido — eso solo ocurre en finalize_wompi_payment_attempt cuando Wompi confirma el pago aprobado.';

REVOKE ALL ON FUNCTION public.prepare_wompi_payment FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_wompi_payment TO authenticated, anon;


-- ============================================================
-- 3. finalize_wompi_payment_attempt — consume/libera la reserva asociada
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
  v_attempt         public.payment_attempts%ROWTYPE;
  v_reservation      public.stock_reservations%ROWTYPE;
  v_order_id        UUID;
  v_order_reference TEXT;
  v_payment_id      UUID;
  v_item            JSONB;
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
    -- Libera la reserva asociada, si existía (carrito sin camisetas ->
    -- sin reserva -> no-op). No genera movimiento de inventario.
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

  -- ---- Verificación de la reserva asociada (solo camisetas) ----
  -- Sin fila -> carrito sin camisetas rastreadas, comportamiento sin
  -- cambios. Con fila -> DECISIÓN DE NEGOCIO DEFINITIVA (ver cabecera):
  -- una reserva que ya no está active al momento de la aprobación NO
  -- puede convertirse en pedido, así el pago haya sido aprobado.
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
    -- inventory_movements(sale) por cada línea. Ya validamos arriba que
    -- v_reservation.status = 'active' en este punto.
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
    UPDATE public.payment_attempts SET status = 'error' WHERE id = v_attempt.id;
    PERFORM public.transition_stock_reservation(sr.id, 'released')
    FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END;

  RETURN QUERY SELECT v_order_id, v_order_reference, FALSE, 'approved'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.finalize_wompi_payment_attempt IS 'Única forma de convertir un payment_attempt en un pedido real (orders+order_items+payment), y solo cuando Wompi reporta APPROVED con monto/moneda coincidentes Y (si el carrito tenía camisetas) su stock_reservation sigue active y no expirada — si la reserva ya no es válida, NO se crea pedido ni se descuenta stock, payment_attempts queda en stock_conflict para revisión manual. Consume la reserva (descuenta on_hand, registra inventory_movements) al aprobar; la libera (sin descontar on_hand) si el pago falla o si la creación del pedido aborta. Idempotente ante reintentos/eventos duplicados de Wompi. SOLO invocable por service_role (webhook/servidor) — nunca desde el navegador.';

REVOKE ALL ON FUNCTION public.finalize_wompi_payment_attempt FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_wompi_payment_attempt TO service_role;

COMMIT;
