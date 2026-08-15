-- ============================================================
-- Migration: corrige regresión introducida por 20260823000000
-- ============================================================
-- Contexto (bug real, reportado por un checkout de invitado que falló con
-- "Debes iniciar sesión para completar tu compra" justo después de aplicar
-- 20260823000000_order_status_flow_and_tracking.sql):
--
--   Esa migración necesitaba UN solo cambio en create_checkout_order: el
--   literal 'pending' -> 'confirmed' en el status inicial de orders. Para
--   eso hizo CREATE OR REPLACE FUNCTION copiando el cuerpo desde
--   20260806000000_order_email_notifications.sql — pero esa NO era la
--   versión vigente de la función. Después de esa migración hubo TRES más
--   que la redefinieron:
--     - 20260807010000_guest_checkout.sql: elimina el RAISE EXCEPTION
--       "Debes iniciar sesión..." (v_profile_id puede ser NULL — invitado)
--       y otorga EXECUTE a `anon` además de `authenticated`.
--     - 20260808000000_order_items_product_reference.sql: agrega
--       product_reference a order_items.
--     - 20260816000000_fix_checkout_order_reference_ambiguity.sql: corrige
--       una ambigüedad de columna.
--     - 20260821000000_newsletter_first_purchase_discount.sql (la ÚLTIMA
--       antes de 20260823000000): reconstruye TODO el precio del pedido
--       server-side (subtotal/descuento/total ya no salen de p_subtotal/
--       p_discount/p_total, sino recalculados desde tshirt/tshirt_variants/
--       promotion_products/newsletter_settings dentro de la misma
--       transacción) y calcula el descuento de primera compra Newsletter.
--
--   20260823000000 pisó todo eso con la versión simple y desactualizada:
--   volvió a exigir sesión (rompiendo checkout de invitado), volvió a
--   confiar en p_subtotal/p_discount/p_total del cliente (hueco de
--   seguridad), perdió el cálculo del descuento Newsletter, perdió
--   product_reference en order_items, y revocó el EXECUTE de `anon`
--   (GRANT ... TO authenticated en vez de TO authenticated, anon).
--
-- Corrección: se restaura EXACTAMENTE el cuerpo de
-- 20260821000000_newsletter_first_purchase_discount.sql (mismo cálculo de
-- precios, mismo descuento Newsletter, mismo product_reference), con el
-- ÚNICO cambio real que necesitaba esta serie de migraciones: el status
-- inicial de `orders` pasa de 'pending' a 'confirmed' en el INSERT. El
-- INSERT de `payment` sigue en 'pending' sin ningún cambio — es
-- payment.status (dominio de valores completamente distinto de
-- orders.status), y el requisito original fue explícito: "el pago seguirá
-- funcionando con la lógica actual, NO modificar la integración de pagos".
-- Se restaura también GRANT ... TO authenticated, anon.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.create_checkout_order(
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
  p_subtotal                   NUMERIC, -- IGNORADO para el cálculo, ver 20260821000000
  p_discount                   NUMERIC, -- IGNORADO para el cálculo, ver 20260821000000
  p_total                      NUMERIC, -- IGNORADO para el cálculo, ver 20260821000000
  p_payment_provider           TEXT,
  p_items                      JSONB
)
RETURNS TABLE (id UUID, reference TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id                 UUID := auth.uid(); -- NULL para invitados; jamás un parámetro recibido del cliente
  v_customer_email              TEXT := NULLIF(TRIM(p_customer_email), '');
  v_email_lower                 TEXT;
  v_order_id                    UUID;
  v_reference                   TEXT;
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
  v_shipping_cost                  NUMERIC := 0; -- sin lógica de envío todavía, igual que hoy
  v_final_total                    NUMERIC;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  IF v_customer_email IS NULL THEN
    RAISE EXCEPTION 'El correo del comprador es requerido';
  END IF;

  v_email_lower := lower(v_customer_email);

  -- ---- Elegibilidad Newsletter ----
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

  -- Único cambio real de esta migración respecto a 20260821000000: status
  -- inicial 'confirmed' en vez de 'pending' (ver
  -- 20260823000000_order_status_flow_and_tracking.sql — 'pending' ya no es
  -- un valor válido de orders.status).
  INSERT INTO public.orders (
    profile_id, recipient_name, recipient_document_type, recipient_document_number,
    shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
    customer_name, customer_email, customer_document, customer_phone,
    subtotal, discount, newsletter_discount, newsletter_discount_percentage, shipping_cost, total, status
  ) VALUES (
    v_profile_id, p_recipient_name, NULLIF(p_recipient_document_type, ''), NULLIF(p_recipient_document_number, ''),
    p_shipping_department, p_shipping_city, p_shipping_address, p_shipping_neighborhood, NULLIF(p_shipping_complement, ''), NULLIF(p_shipping_notes, ''), p_shipping_phone,
    p_customer_name, v_customer_email, p_customer_document, p_customer_phone,
    v_subtotal_total, v_promo_discount_total, v_newsletter_discount_total, v_newsletter_applied_pct, v_shipping_cost, v_final_total, 'confirmed'
  )
  RETURNING orders.id, orders.reference INTO v_order_id, v_reference;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_priced_items)
  LOOP
    INSERT INTO public.order_items (
      order_id, variant_id, product_id, quantity, unit_price, product_name, color, size, image_url,
      product_reference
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

  -- payment.status: SIN CAMBIOS, sigue 'pending' — dominio de valores
  -- distinto de orders.status (OrderPaymentStatus), y el requisito del
  -- flujo de estados fue explícito en no tocar la integración de pagos.
  INSERT INTO public.payment (order_id, status, amount, provider)
  VALUES (v_order_id, 'pending', v_final_total, p_payment_provider);

  RETURN QUERY SELECT v_order_id, v_reference;
END;
$$;

COMMENT ON FUNCTION public.create_checkout_order IS 'Crea orders + order_items + payment en una sola transacción, recalculando precio/descuentos server-side (ver 20260821000000_newsletter_first_purchase_discount.sql). SECURITY DEFINER: profile_id siempre sale de auth.uid() (NULL para invitados), nunca de un parámetro. Status inicial de orders: confirmed (ver 20260823000000_order_status_flow_and_tracking.sql); payment.status sigue en pending hasta la integración real de Wompi.';

-- Restaura el acceso de invitados (checkout sin sesión), revocado por
-- error en 20260823000000.
REVOKE ALL ON FUNCTION public.create_checkout_order FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_checkout_order TO authenticated, anon;

COMMIT;
