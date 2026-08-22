-- ============================================================
-- Migration: get_order_tracking expone product_reference/product_type/
-- product_id por item (para poder mostrar referencia y desglose de Combo
-- en /rastrear-pedido, igual nivel de detalle que Admin → Pedidos)
-- ============================================================
-- Contexto (ver requisito "Información de productos en el rastreo"):
--   get_order_tracking (20260805000000_public_order_tracking_rpc.sql,
--   última vez tocada en 20260805020000_orders_add_shipping_neighborhood.sql)
--   solo devolvía id/product_name/color/size/image_url/quantity/unit_price
--   por item — sin product_reference (para mostrar "Referencia: MDC-0040")
--   ni product_type/product_id (para saber si un item es un Combo y poder
--   resolver sus componentes). Sin esto, /rastrear-pedido no tenía forma de
--   ofrecer el mismo detalle que ya tiene Admin → Pedidos.
--
--   product_id de un item YA es visible indirectamente (product_name/
--   product_reference ya identifican el producto comprado) — exponerlo acá
--   no filtra nada nuevo, y es lo que necesita la capa de aplicación
--   (getOrderTracking en orders_service.ts) para reutilizar EXACTAMENTE
--   las mismas funciones que ya usa getAdminOrder
--   (resolveLegacyTshirtReferences / resolveOrderComboDetails) — nunca se
--   reimplementa esa resolución en SQL. product_id nunca llega al cliente
--   tal cual: la capa de aplicación lo usa solo puertas adentro y lo omite
--   del objeto final (mismo tipo AdminOrderItem que ya usa el panel admin,
--   que no tiene ese campo).
--
--   CREATE OR REPLACE alcanza (mismo criterio que
--   20260805020000_orders_add_shipping_neighborhood.sql): la firma
--   (p_reference, p_customer_document) no cambia, solo el JSONB que arma.
-- ============================================================

BEGIN;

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
      'unit_price', oi.unit_price,
      'product_reference', oi.product_reference,
      'product_type', oi.product_type,
      'product_id', oi.product_id
    )) AS items
    FROM public.order_items oi
    WHERE oi.order_id = o.id
  ) i ON TRUE
  WHERE o.reference = v_reference
    AND o.customer_document = v_document;

  RETURN v_result;
END;
$$;

COMMENT ON FUNCTION public.get_order_tracking IS 'Rastreo público de un pedido: exige referencia Y cédula del comprador coincidiendo en una única consulta (/rastrear-pedido). SECURITY DEFINER: whitelist de columnas seguras, sin dirección exacta, sin profile_id/payment. product_reference/product_type/product_id por item (desde 20260914000000) para que la capa de aplicación pueda reutilizar resolveLegacyTshirtReferences/resolveOrderComboDetails (mismas funciones que getAdminOrder) y mostrar el mismo nivel de detalle que Admin → Pedidos — product_id nunca se expone tal cual al cliente final, solo se usa server-side.';

REVOKE ALL ON FUNCTION public.get_order_tracking(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_tracking(TEXT, TEXT) TO anon, authenticated;

COMMIT;
