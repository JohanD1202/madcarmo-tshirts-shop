-- ============================================================
-- Migration: poblar order_items.product_reference
-- ============================================================
-- Contexto:
--   order_items.product_reference ya existe desde
--   20260802000000_orders_payment_structure_improvement.sql ("copia
--   congelada de tshirt.reference al momento de la compra"), pero
--   create_checkout_order nunca la escribió — ni en su definición
--   original (20260803000000) ni en la vigente hoy
--   (20260807010000_guest_checkout.sql, que agregó soporte para
--   invitados). El panel de administración necesita mostrar la
--   referencia MDC-xxxx de cada camiseta comprada junto a cada item del
--   pedido; sin esta columna poblada no hay forma de leerla ahí.
--
--   Misma firma de 19 parámetros que la versión vigente (sin cambios de
--   contrato para el cliente que la invoca desde el checkout): se agrega
--   únicamente la resolución de `tshirt.reference` a partir de
--   `product_id` (server-side, dentro de la propia función SECURITY
--   DEFINER — nunca confiado del cliente) y se persiste en
--   `order_items.product_reference`.
--
--   No se toca `sku`: no existe ninguna fuente de dato para eso en el
--   esquema actual (ni tshirt ni tshirt_variants tienen una columna sku)
--   — fuera de alcance de este cambio, que solo pide la referencia
--   MDC-xxxx.
--
--   Pedidos ya existentes (creados antes de correr esta migración)
--   quedan sin `product_reference` (NULL) — no hay forma confiable de
--   reconstruirla retroactivamente, tal como ya documentó
--   20260802000000 al agregar la columna. Pedidos nuevos sí la tendrán.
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
  p_subtotal                   NUMERIC,
  p_discount                   NUMERIC,
  p_total                      NUMERIC,
  p_payment_provider           TEXT,
  p_items                      JSONB
)
RETURNS TABLE (id UUID, reference TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id        UUID := auth.uid(); -- NULL para invitados; jamás un parámetro recibido del cliente
  v_customer_email     TEXT := NULLIF(TRIM(p_customer_email), '');
  v_order_id           UUID;
  v_reference          TEXT;
  v_item               JSONB;
  v_item_product_id    UUID;
  v_product_reference  TEXT;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  IF v_customer_email IS NULL THEN
    RAISE EXCEPTION 'El correo del comprador es requerido';
  END IF;

  INSERT INTO public.orders (
    profile_id, recipient_name, recipient_document_type, recipient_document_number,
    shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
    customer_name, customer_email, customer_document, customer_phone,
    subtotal, discount, shipping_cost, total, status
  ) VALUES (
    v_profile_id, p_recipient_name, NULLIF(p_recipient_document_type, ''), NULLIF(p_recipient_document_number, ''),
    p_shipping_department, p_shipping_city, p_shipping_address, p_shipping_neighborhood, NULLIF(p_shipping_complement, ''), NULLIF(p_shipping_notes, ''), p_shipping_phone,
    p_customer_name, v_customer_email, p_customer_document, p_customer_phone,
    p_subtotal, p_discount, 0, p_total, 'pending'
  )
  RETURNING orders.id, orders.reference INTO v_order_id, v_reference;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := (v_item->>'product_id')::UUID;

    -- Resuelto server-side desde tshirt.reference (nunca del payload del
    -- cliente): si el producto ya no existe (borrado entre el armado del
    -- carrito y el checkout), queda NULL igual que product_id.
    SELECT reference INTO v_product_reference
    FROM public.tshirt
    WHERE id = v_item_product_id;

    INSERT INTO public.order_items (
      order_id, variant_id, product_id, quantity, unit_price, product_name, color, size, image_url,
      product_reference
    ) VALUES (
      v_order_id,
      (v_item->>'variant_id')::UUID,
      v_item_product_id,
      (v_item->>'quantity')::INT,
      (v_item->>'unit_price')::NUMERIC,
      v_item->>'product_name',
      v_item->>'color',
      v_item->>'size',
      v_item->>'image_url',
      v_product_reference
    );

    v_product_reference := NULL;
  END LOOP;

  INSERT INTO public.payment (order_id, status, amount, provider)
  VALUES (v_order_id, 'pending', p_total, p_payment_provider);

  RETURN QUERY SELECT v_order_id, v_reference;
END;
$$;

REVOKE ALL ON FUNCTION public.create_checkout_order FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_checkout_order TO authenticated, anon;

COMMIT;
