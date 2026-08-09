-- ============================================================
-- Migration: RPC pública de rastreo de pedidos por referencia
-- ============================================================
-- Contexto:
--   /rastrear-pedido permite a cualquier visitante (sin sesión) consultar
--   un pedido por su referencia (ej. ORD-000032). La policy "customer sees
--   own orders" (ver 20260726150000_checkout_database_refactor.sql) exige
--   profile_id = auth.uid(), así que un visitante anónimo (o incluso un
--   comprador autenticado consultando el pedido de otra persona) nunca
--   pasaría RLS con un SELECT directo a orders/order_items.
--
--   Esta función NO relaja esa policy. En vez de eso expone un camino
--   alterno (SECURITY DEFINER) que:
--     1. Busca por coincidencia EXACTA de reference (sin ILIKE, sin
--        wildcards: no debe poder usarse para enumerar pedidos).
--     2. Devuelve únicamente las columnas necesarias para la página
--        pública de rastreo — nunca profile_id, ids internos,
--        customer_email/customer_document, ni nada de `payment`
--        (provider_transaction_id, webhook_payload, provider_response,
--        etc.). El whitelist de columnas vive en el SELECT de abajo, no
--        en el cliente: aunque alguien inspeccione el tráfico de red, no
--        hay más datos que los que esta función decide devolver.
--
-- Seguridad:
--   GRANT EXECUTE a anon Y authenticated a propósito: la página de
--   rastreo es pública, sin login. La búsqueda por igualdad exacta sobre
--   `reference` (formato ORD-NNNNNN, secuencial) es el mismo modelo de
--   "quien tenga el número puede consultarlo" que ya usan la mayoría de
--   couriers/e-commerce — no se agrega verificación adicional (documento/
--   teléfono) porque no fue pedida; queda como mejora futura si se
--   necesita, no lógica de negocio nueva de esta migración.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_order_tracking(p_reference TEXT)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reference TEXT := UPPER(TRIM(p_reference));
  v_order     JSONB;
  v_items     JSONB;
BEGIN
  SELECT to_jsonb(o) INTO v_order
  FROM (
    SELECT
      reference, created_at, status, delivery_method,
      subtotal, discount, shipping_cost, total,
      recipient_name, recipient_document_type, recipient_document_number,
      shipping_department, shipping_city, shipping_address, shipping_complement, shipping_notes, shipping_phone
    FROM public.orders
    WHERE reference = v_reference
  ) o;

  IF v_order IS NULL THEN
    RETURN NULL;
  END IF;

  SELECT COALESCE(jsonb_agg(jsonb_build_object(
    'id', oi.id,
    'product_name', oi.product_name,
    'color', oi.color,
    'size', oi.size,
    'image_url', oi.image_url,
    'quantity', oi.quantity,
    'unit_price', oi.unit_price
  )), '[]'::jsonb)
  INTO v_items
  FROM public.order_items oi
  JOIN public.orders ord ON ord.id = oi.order_id
  WHERE ord.reference = v_reference;

  RETURN v_order || jsonb_build_object('items', v_items);
END;
$$;

COMMENT ON FUNCTION public.get_order_tracking IS 'Rastreo público de un pedido por referencia exacta (/rastrear-pedido). SECURITY DEFINER: expone solo un whitelist de columnas seguras para el comprador, nunca profile_id/ids internos/datos de payment.';

REVOKE ALL ON FUNCTION public.get_order_tracking FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_tracking(TEXT) TO anon, authenticated;

COMMIT;
