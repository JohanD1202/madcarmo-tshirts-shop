-- ============================================================
-- Migration: guest checkout
-- ============================================================
-- Contexto:
--   El checkout exigía sesión activa para crear un pedido (tanto en el
--   cliente como dentro de create_checkout_order, que lanzaba una
--   excepción si auth.uid() era NULL). Se permite ahora comprar sin
--   cuenta: el comprador sigue dando nombre/correo/documento/teléfono/
--   envío en el formulario de checkout, y el pedido queda identificado
--   como "de invitado" con profile_id NULL — nunca un profile_id
--   sintético ni asignado a otra cuenta.
--
--   Seguridad: v_profile_id sigue siendo EXCLUSIVAMENTE auth.uid(), nunca
--   un parámetro — así que un request autenticado sigue quedando ligado a
--   su propia cuenta real de forma automática e inevitable, exactamente
--   igual que antes. La policy "customer creates orders" (profile_id =
--   auth.uid(), ver checkout_database_refactor.sql) NO se toca ni se
--   relaja: sigue bloqueando cualquier INSERT directo a orders vía
--   REST/anon-key (con o sin profile_id NULL, `NULL = auth.uid()` nunca es
--   verdadero para una request anónima). La única puerta de entrada para
--   crear un pedido sigue siendo esta función SECURITY DEFINER — antes
--   solo alcanzable por `authenticated`, ahora también por `anon`, pero
--   con exactamente la misma validación interna (carrito no vacío, correo
--   de contacto obligatorio) que ya tenía para usuarios autenticados.
-- ============================================================

BEGIN;

ALTER TABLE public.orders ALTER COLUMN profile_id DROP NOT NULL;

COMMENT ON COLUMN public.orders.profile_id IS 'NULL para pedidos de invitado (checkout sin sesión) — nunca un profile_id sintético ni de otra cuenta. El comprador invitado consulta su pedido vía get_order_tracking(reference, customer_document), no por profile_id.';

-- Misma firma (19 parámetros) que la versión anterior
-- (20260806000000_order_email_notifications.sql) -> CREATE OR REPLACE
-- alcanza, no hace falta DROP FUNCTION. Único cambio real: se quita el
-- `IF v_profile_id IS NULL THEN RAISE EXCEPTION 'Debes iniciar sesión...'`.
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
  v_profile_id     UUID := auth.uid(); -- NULL para invitados; jamás un parámetro recibido del cliente
  v_customer_email TEXT := NULLIF(TRIM(p_customer_email), '');
  v_order_id       UUID;
  v_reference      TEXT;
  v_item           JSONB;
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
    INSERT INTO public.order_items (
      order_id, variant_id, product_id, quantity, unit_price, product_name, color, size, image_url
    ) VALUES (
      v_order_id,
      (v_item->>'variant_id')::UUID,
      (v_item->>'product_id')::UUID,
      (v_item->>'quantity')::INT,
      (v_item->>'unit_price')::NUMERIC,
      v_item->>'product_name',
      v_item->>'color',
      v_item->>'size',
      v_item->>'image_url'
    );
  END LOOP;

  INSERT INTO public.payment (order_id, status, amount, provider)
  VALUES (v_order_id, 'pending', p_total, p_payment_provider);

  RETURN QUERY SELECT v_order_id, v_reference;
END;
$$;

REVOKE ALL ON FUNCTION public.create_checkout_order FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_checkout_order TO authenticated, anon;

COMMIT;
