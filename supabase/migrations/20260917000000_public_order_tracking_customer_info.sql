-- ============================================================
-- Migration: get_order_tracking expone customer_name/email/document/phone
-- (para la Card "Cliente" de /rastrear-pedido, con enmascarado en la UI)
-- ============================================================
-- Contexto (ver requisito "/rastrear-pedido — información del cliente"):
--   get_order_tracking (20260805000000_public_order_tracking_rpc.sql,
--   última vez tocada en 20260914000000_public_order_tracking_item_details.sql)
--   nunca devolvía customer_name/customer_email/customer_document/
--   customer_phone — PublicOrderDetail (types/database.ts) los omitía a
--   propósito ("el documento del comprador es solo un parámetro de
--   búsqueda, nunca se devuelve"). Ahora /rastrear-pedido debe mostrar esos
--   cuatro datos (nombre/teléfono/documento enmascarados, correo completo)
--   en una Card "Cliente" nueva — sin esto expuesto por la RPC, la capa de
--   aplicación no tiene forma de obtenerlos respetando RLS para un
--   visitante sin sesión.
--
--   No es una exposición nueva de facto: quien consulta esta RPC YA debe
--   conocer customer_document de memoria para que el WHERE de abajo
--   encuentre una fila (ver v_document) — remoto no gana acceso a nada que
--   no supiera ya al escribirlo en el formulario. name/email/phone sí son
--   datos nuevos que antes no se devolvían; por eso la capa de aplicación
--   (OrderTrackingResult.tsx) los enmascara con
--   lib/utils/mask_personal_data.ts (mismo criterio que ya aplica a
--   recipient_name/recipient_document_number/shipping_phone), salvo el
--   correo, que el requisito pide mostrar completo.
--
--   El botón "Descargar PDF" de /rastrear-pedido (DownloadTrackingPdfButton.tsx)
--   sigue sin mostrar esta Card: pasa explícitamente estos cuatro campos en
--   blanco a downloadOrderPdf, así que el PDF descargable no cambia (ver
--   requisito "no modificar el formato de los PDF que ya está correcto").
--
--   CREATE OR REPLACE alcanza (mismo criterio que la migración anterior):
--   la firma (p_reference, p_customer_document) no cambia, solo el JSONB
--   que arma.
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
    'customer_name', o.customer_name,
    'customer_email', o.customer_email,
    'customer_document', o.customer_document,
    'customer_phone', o.customer_phone,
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

COMMENT ON FUNCTION public.get_order_tracking IS 'Rastreo público de un pedido: exige referencia Y cédula del comprador coincidiendo en una única consulta (/rastrear-pedido). SECURITY DEFINER: whitelist de columnas seguras, sin dirección exacta, sin profile_id/payment. customer_name/customer_email/customer_document/customer_phone (desde 20260917000000) para la Card "Cliente" del rastreo público — la capa de aplicación enmascara nombre/teléfono/documento (mask_personal_data.ts) y muestra el correo completo; el PDF descargable del rastreo sigue sin esta información. product_reference/product_type/product_id por item (desde 20260914000000) para que la capa de aplicación pueda reutilizar resolveLegacyTshirtReferences/resolveOrderComboDetails (mismas funciones que getAdminOrder) y mostrar el mismo nivel de detalle que Admin → Pedidos — product_id nunca se expone tal cual al cliente final, solo se usa server-side.';

REVOKE ALL ON FUNCTION public.get_order_tracking(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_order_tracking(TEXT, TEXT) TO anon, authenticated;

COMMIT;
