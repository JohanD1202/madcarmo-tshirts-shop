-- ============================================================
-- Migration: RPCs de la integración de Wompi
-- ============================================================
-- Contexto:
--   Ver 20260825000000_wompi_payment_attempts.sql para el porqué de la
--   tabla payment_attempts. Esta migración agrega las tres funciones que
--   la rodean:
--
--   1. prepare_wompi_payment: reemplaza a create_checkout_order COMO
--      PUNTO DE ENTRADA DEL CHECKOUT (el checkout ya no llama a
--      create_checkout_order — esa función queda intacta en la base,
--      sin usarse, para no tocar código security-critical que funciona
--      hoy). Misma lógica de recálculo de precio real server-side que
--      create_checkout_order (copiada a propósito, no extraída a un
--      helper compartido — evita modificar esa función existente),
--      aplicada sobre la MISMA fuente de verdad (tshirt/tshirt_variants/
--      promotion_products/promotions/newsletter_settings), pero en vez
--      de insertar en orders/order_items/payment, guarda el resultado
--      YA PRECIADO como snapshot en payment_attempts. Ningún pedido
--      existe todavía en este punto.
--
--   2. finalize_wompi_payment_attempt: la ÚNICA forma en que un
--      payment_attempt se convierte en un pedido real. Se invoca
--      exclusivamente desde servidor (webhook de eventos de Wompi, o el
--      fallback de verificación activa desde la página de retorno),
--      nunca desde el navegador — GRANT EXECUTE only a service_role, a
--      diferencia de create_checkout_order/prepare_wompi_payment (que sí
--      son alcanzables por anon/authenticated, porque su superficie de
--      ataque ya está acotada: como mucho crean OTRO intento de pago,
--      nunca un pedido ni un pago aprobado). Idempotente: si el intento
--      ya está en un estado terminal, no repite nada. Si aprueba,
--      inserta el pedido desde el snapshot ya congelado en
--      prepare_wompi_payment (nunca vuelve a recalcular precios: el
--      monto que Wompi cobró de verdad, fijado por la firma de
--      integridad al iniciar el checkout, debe coincidir exactamente con
--      el total del pedido). Reutiliza el trigger existente
--      payment_sync_orders_paid_at_from_payment (ver
--      20260821000000_newsletter_first_purchase_discount.sql):
--      payment se inserta en 'pending' y se actualiza a 'approved' en un
--      segundo paso, exactamente como ya lo hacía create_checkout_order
--      antes de esta integración, para que ese UPDATE dispare el trigger
--      (que fija orders.paid_at y protege contra doble descuento
--      Newsletter vía el índice único
--      orders_one_newsletter_discount_per_paid_email) sin duplicar esa
--      lógica.
--
--   3. get_wompi_payment_attempt_status: lectura pública mínima (mismo
--      patrón que get_order_tracking) para que la página de retorno
--      pueda mostrar un resultado sin exponer el snapshot completo del
--      intento.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. prepare_wompi_payment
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
  v_item_variant_id             UUID;
  v_item_quantity                INT;
  v_item_base_price              NUMERIC;
  v_item_reference                TEXT;
  v_item_color                    TEXT;
  v_item_size                     TEXT;
  v_item_discounted_price          NUMERIC; -- NULL si ninguna promoción de precio le aplica ahora
  v_item_final_price               NUMERIC;
  v_newsletter_confirmed           BOOLEAN;
  v_already_purchased              BOOLEAN;
  v_newsletter_pct                 SMALLINT;
  v_newsletter_eligible            BOOLEAN;
  v_subtotal_total                 NUMERIC := 0; -- SUM(tshirt.price * qty) real
  v_promo_discount_total           NUMERIC := 0; -- SUM((base - final) * qty) real
  v_newsletter_discount_total      NUMERIC := 0;
  v_newsletter_applied_pct         SMALLINT;
  v_shipping_cost                  NUMERIC := 0; -- sin lógica de envío todavía, igual que create_checkout_order
  v_final_total                    NUMERIC;
  v_checkout_payload               JSONB;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  IF v_customer_email IS NULL THEN
    RAISE EXCEPTION 'El correo del comprador es requerido';
  END IF;

  v_email_lower := lower(v_customer_email);

  -- ---- Elegibilidad Newsletter (mismo criterio que create_checkout_order) ----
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

  -- ---- Reconstrucción del precio real, item por item (idéntico a create_checkout_order) ----
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := (v_item->>'product_id')::UUID;
    v_item_variant_id := (v_item->>'variant_id')::UUID;
    v_item_quantity := (v_item->>'quantity')::INT;

    IF v_item_product_id IS NULL OR v_item_variant_id IS NULL THEN
      RAISE EXCEPTION 'Uno de los productos del carrito es inválido';
    END IF;

    IF v_item_quantity IS NULL OR v_item_quantity <= 0 THEN
      RAISE EXCEPTION 'La cantidad de uno de los productos del carrito no es válida';
    END IF;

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
  -- intento en la URL pública de retorno.
  v_reference := 'PAY-' || REPLACE(uuid_generate_v4()::text, '-', '');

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

  RETURN QUERY SELECT v_attempt_id, v_reference, ROUND(v_final_total * 100)::BIGINT, 'COP'::CHAR(3);
END;
$$;

COMMENT ON FUNCTION public.prepare_wompi_payment IS 'Punto de entrada del checkout: recalcula el precio real server-side (misma lógica que create_checkout_order, copiada a propósito) y guarda un snapshot ya preciado en payment_attempts. NO crea ningún pedido — eso solo ocurre en finalize_wompi_payment_attempt cuando Wompi confirma el pago aprobado.';

REVOKE ALL ON FUNCTION public.prepare_wompi_payment FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_wompi_payment TO authenticated, anon;


-- ============================================================
-- 2. finalize_wompi_payment_attempt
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
  v_attempt        public.payment_attempts%ROWTYPE;
  v_order_id       UUID;
  v_order_reference TEXT;
  v_payment_id     UUID;
  v_item           JSONB;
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
  -- (reintento de Wompi del mismo evento DECLINED/VOIDED/ERROR).
  IF v_attempt.status IN ('declined', 'voided', 'error') THEN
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
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, lower(p_wompi_status);
    RETURN;
  END IF;

  IF p_wompi_status IS DISTINCT FROM 'APPROVED' THEN
    -- Estado no contemplado explícitamente por Wompi: se deja registrado
    -- (ya ocurrió arriba) pero no se procesa como aprobación.
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, v_attempt.status;
    RETURN;
  END IF;

  -- APPROVED: el monto/moneda que Wompi reporta como cobrado debe
  -- coincidir EXACTAMENTE con lo que se le pidió cobrar al iniciar el
  -- checkout (ver prepare_wompi_payment) — nunca se confía en un monto
  -- distinto, así haya llegado con una firma válida.
  -- No se usa RAISE EXCEPTION acá (a diferencia de la guarda de "intento no
  -- encontrado" más arriba): lanzar abortaría TODA la transacción de esta
  -- llamada, incluido el UPDATE de abajo que dejaría el desajuste
  -- registrado para diagnóstico — con RAISE EXCEPTION ese registro nunca
  -- llegaría a persistir. RAISE WARNING sí queda en los logs de Postgres
  -- sin abortar nada.
  IF p_wompi_amount_in_cents IS DISTINCT FROM v_attempt.amount_in_cents
     OR p_wompi_currency IS DISTINCT FROM v_attempt.currency THEN
    UPDATE public.payment_attempts SET status = 'error' WHERE id = v_attempt.id;
    RAISE WARNING 'Monto/moneda reportado por Wompi (% %) no coincide con el intento de pago % (% %)',
      p_wompi_amount_in_cents, p_wompi_currency, p_reference, v_attempt.amount_in_cents, v_attempt.currency;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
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
        order_id, variant_id, product_id, quantity, unit_price, product_name, color, size, image_url, product_reference
      ) VALUES (
        v_order_id,
        (v_item->>'variant_id')::UUID,
        (v_item->>'product_id')::UUID,
        (v_item->>'quantity')::INT,
        (v_item->>'unit_price')::NUMERIC,
        v_item->>'product_name',
        v_item->>'color',
        v_item->>'size',
        v_item->>'image_url',
        v_item->>'product_reference'
      );
    END LOOP;

    -- Se inserta en 'pending' y se actualiza a 'approved' en un segundo
    -- paso (en vez de insertar directo en 'approved') para que el UPDATE
    -- dispare payment_sync_orders_paid_at_from_payment (ver cabecera de
    -- esta migración) — reutiliza tal cual ese trigger y su protección
    -- contra doble descuento Newsletter, sin duplicar esa lógica acá.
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
    -- Savepoint implícito del bloque BEGIN/EXCEPTION (mismo mecanismo que
    -- usa sync_orders_paid_at_from_payment): revierte el INSERT del
    -- pedido. A diferencia de esa función, acá NO se vuelve a lanzar la
    -- excepción (RAISE) — este bloque corre dentro de una función
    -- invocada por el webhook de Wompi, que necesita poder registrar el
    -- resultado como 'error' de forma durable (ej. condición de carrera
    -- con el índice único de descuento Newsletter). Si se relanzara, TODA
    -- la transacción de esta llamada haría rollback, incluido este mismo
    -- UPDATE de diagnóstico, dejando el intento sin ningún rastro de qué
    -- pasó.
    UPDATE public.payment_attempts SET status = 'error' WHERE id = v_attempt.id;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END;

  RETURN QUERY SELECT v_order_id, v_order_reference, FALSE, 'approved'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.finalize_wompi_payment_attempt IS 'Única forma de convertir un payment_attempt en un pedido real (orders+order_items+payment), y solo cuando Wompi reporta APPROVED con monto/moneda coincidentes. Idempotente ante reintentos/eventos duplicados de Wompi. SOLO invocable por service_role (webhook/servidor) — nunca desde el navegador.';

REVOKE ALL ON FUNCTION public.finalize_wompi_payment_attempt FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_wompi_payment_attempt TO service_role;


-- ============================================================
-- 3. get_wompi_payment_attempt_status
-- ============================================================
-- Mismo patrón que get_order_tracking (20260805000000): lectura pública
-- mínima, por igualdad exacta de referencia (no adivinable — ver
-- payment_attempts.reference), para que la página de retorno pueda
-- mostrar un resultado sin exponer el snapshot completo del intento
-- (datos de comprador/envío) ni el payload crudo de Wompi.
CREATE OR REPLACE FUNCTION public.get_wompi_payment_attempt_status(p_reference TEXT)
RETURNS TABLE (status TEXT, order_reference TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT pa.status, o.reference
  FROM public.payment_attempts pa
  LEFT JOIN public.orders o ON o.id = pa.order_id
  WHERE pa.reference = p_reference;
$$;

COMMENT ON FUNCTION public.get_wompi_payment_attempt_status IS 'Lectura pública mínima del resultado de un intento de pago (para /carrito/retorno). Nunca expone el snapshot de checkout ni el payload de Wompi.';

REVOKE ALL ON FUNCTION public.get_wompi_payment_attempt_status FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_wompi_payment_attempt_status(TEXT) TO anon, authenticated;

COMMIT;
