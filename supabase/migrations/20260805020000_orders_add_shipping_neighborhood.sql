-- ============================================================
-- Migration: orders.shipping_neighborhood (Barrio / Conjunto)
-- ============================================================
-- Contexto:
--   Para envíos en Colombia el barrio/conjunto es un dato importante de
--   entrega, junto a departamento/municipio/dirección. Se agrega como
--   columna obligatoria de `orders` y se propaga por todo el flujo que la
--   crea (create_checkout_order) y la expone (get_order_tracking).
--
-- Estrategia de migración segura para filas existentes:
--   La columna debe terminar NOT NULL, pero pedidos ya creados no tienen
--   este dato. Se agrega nullable, se hace backfill con un valor temporal
--   explícito ('Sin especificar' — nunca un string vacío, para que no se
--   confunda con "campo vacío" en la UI) solo en las filas existentes, y
--   recién ahí se aplica el NOT NULL. Pedidos nuevos siempre lo mandan
--   real (ver validateCheckoutShipping, obligatorio en el formulario).
--
-- Por qué DROP + CREATE en create_checkout_order (no CREATE OR REPLACE):
--   Se agrega un parámetro nuevo → cambia la firma de la función. Postgres
--   identifica una función por nombre + tipos de parámetros: un CREATE OR
--   REPLACE con una firma distinta no reemplaza la versión vieja, crea una
--   función SOBRECARGADA nueva y deja la de 17 parámetros intacta y
--   ejecutable — esa dejaría shipping_neighborhood sin enviar y fallaría
--   igual contra el NOT NULL, pero de forma menos clara que si la función
--   vieja directamente no existiera. Mismo criterio ya usado en
--   20260805010000_public_order_tracking_require_document.sql.
--   get_order_tracking, en cambio, mantiene su firma (p_reference,
--   p_customer_document) — ahí sí alcanza con CREATE OR REPLACE.
-- ============================================================

BEGIN;

ALTER TABLE public.orders ADD COLUMN shipping_neighborhood TEXT;

UPDATE public.orders
SET shipping_neighborhood = 'Sin especificar'
WHERE shipping_neighborhood IS NULL;

ALTER TABLE public.orders ALTER COLUMN shipping_neighborhood SET NOT NULL;

COMMENT ON COLUMN public.orders.shipping_neighborhood IS 'Barrio o conjunto residencial de la dirección de envío. Obligatorio para pedidos creados por create_checkout_order; pedidos anteriores a esta migración quedaron con el valor temporal ''Sin especificar''.';

DROP FUNCTION IF EXISTS public.create_checkout_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, JSONB
);

CREATE FUNCTION public.create_checkout_order(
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
  v_profile_id UUID := auth.uid();
  v_order_id   UUID;
  v_reference  TEXT;
  v_item       JSONB;
BEGIN
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para completar tu compra';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  INSERT INTO public.orders (
    profile_id, recipient_name, recipient_document_type, recipient_document_number,
    shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
    customer_name, customer_document, customer_phone,
    subtotal, discount, shipping_cost, total, status
  ) VALUES (
    v_profile_id, p_recipient_name, NULLIF(p_recipient_document_type, ''), NULLIF(p_recipient_document_number, ''),
    p_shipping_department, p_shipping_city, p_shipping_address, p_shipping_neighborhood, NULLIF(p_shipping_complement, ''), NULLIF(p_shipping_notes, ''), p_shipping_phone,
    p_customer_name, p_customer_document, p_customer_phone,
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

COMMENT ON FUNCTION public.create_checkout_order IS 'Crea orders + order_items + payment en una sola transacción (checkout, previo a integración de pasarela). SECURITY DEFINER: profile_id siempre sale de auth.uid(), nunca de un parámetro, para que un pedido no pueda crearse a nombre de otro usuario.';

REVOKE ALL ON FUNCTION public.create_checkout_order FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_checkout_order TO authenticated;

-- get_order_tracking mantiene su firma (p_reference, p_customer_document):
-- solo se agrega shipping_neighborhood al whitelist de columnas devuelto,
-- así que CREATE OR REPLACE alcanza (no hay overload viejo que limpiar).
CREATE OR REPLACE FUNCTION public.get_order_tracking(p_reference TEXT, p_customer_document TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reference TEXT := UPPER(TRIM(p_reference));
  v_document  TEXT := TRIM(p_customer_document);
  v_result    JSONB;
BEGIN
  SELECT jsonb_build_object(
    'reference', o.reference,
    'created_at', o.created_at,
    'status', o.status,
    'delivery_method', o.delivery_method,
    'subtotal', o.subtotal,
    'discount', o.discount,
    'shipping_cost', o.shipping_cost,
    'total', o.total,
    'recipient_name', o.recipient_name,
    'recipient_document_type', o.recipient_document_type,
    'recipient_document_number', o.recipient_document_number,
    'shipping_department', o.shipping_department,
    'shipping_city', o.shipping_city,
    'shipping_neighborhood', o.shipping_neighborhood,
    'shipping_phone', o.shipping_phone,
    'items', COALESCE(i.items, '[]'::jsonb)
  )
  INTO v_result
  FROM public.orders o
  LEFT JOIN LATERAL (
    SELECT jsonb_agg(jsonb_build_object(
      'id', oi.id,
      'product_name', oi.product_name,
      'color', oi.color,
      'size', oi.size,
      'image_url', oi.image_url,
      'quantity', oi.quantity,
      'unit_price', oi.unit_price
    )) AS items
    FROM public.order_items oi
    WHERE oi.order_id = o.id
  ) i ON TRUE
  WHERE o.reference = v_reference
    AND o.customer_document = v_document;

  RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.get_order_tracking IS 'Rastreo público de un pedido: exige referencia Y cédula del comprador coincidiendo en una única consulta (/rastrear-pedido). SECURITY DEFINER: whitelist de columnas seguras, sin dirección exacta, sin profile_id/ids internos/payment.';

REVOKE ALL ON FUNCTION public.get_order_tracking(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_tracking(TEXT, TEXT) TO anon, authenticated;

COMMIT;
