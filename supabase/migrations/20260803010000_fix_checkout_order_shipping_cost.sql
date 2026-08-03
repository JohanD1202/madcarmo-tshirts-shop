-- ============================================================
-- Migration: fix create_checkout_order — shipping_cost NOT NULL
-- ============================================================
-- Contexto:
--   Bug real encontrado reproduciendo la RPC en vivo (usuario de prueba +
--   producto real): orders.shipping_cost es NUMERIC(10,2) NOT NULL
--   DEFAULT 0 desde 20260726150000_checkout_database_refactor.sql — nunca
--   fue nullable. create_checkout_order (ver
--   20260803000000_checkout_create_order_rpc.sql) insertaba NULL ahí por
--   error, así que el 100% de las llamadas fallaban con:
--     23502 — null value in column "shipping_cost" violates not-null
--     constraint
--   shipping_cost no es un parámetro de la función (está fijo en el
--   cuerpo), así que el frontend no tenía forma de evitar este error.
--
-- Alcance: ÚNICO cambio — shipping_cost pasa de NULL a 0 en el INSERT de
-- orders. Nada más de la función se modifica (misma firma, misma lógica,
-- mismos permisos). 0 sigue significando "sin costo de envío calculado
-- todavía", coherente con el DEFAULT 0 de la columna — cuando exista
-- lógica de tarifas, esa integración lo actualizará con UPDATE.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.create_checkout_order(
  p_recipient_name             TEXT,
  p_recipient_document_type    TEXT,
  p_recipient_document_number  TEXT,
  p_shipping_department        TEXT,
  p_shipping_city              TEXT,
  p_shipping_address           TEXT,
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
    shipping_department, shipping_city, shipping_address, shipping_complement, shipping_notes, shipping_phone,
    customer_name, customer_document, customer_phone,
    subtotal, discount, shipping_cost, total, status
  ) VALUES (
    v_profile_id, p_recipient_name, NULLIF(p_recipient_document_type, ''), NULLIF(p_recipient_document_number, ''),
    p_shipping_department, p_shipping_city, p_shipping_address, NULLIF(p_shipping_complement, ''), NULLIF(p_shipping_notes, ''), p_shipping_phone,
    p_customer_name, p_customer_document, p_customer_phone,
    -- shipping_cost: 0, no NULL (la columna es NOT NULL DEFAULT 0). Este
    -- es el único cambio de esta migración respecto a la versión anterior
    -- de la función.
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

COMMIT;
