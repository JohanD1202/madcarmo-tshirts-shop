-- ============================================================
-- Migration: get_order_tracking ahora exige referencia + cédula
-- ============================================================
-- Contexto:
--   get_order_tracking (ver 20260805000000_public_order_tracking_rpc.sql)
--   solo pedía la referencia del pedido. Como orders.reference es
--   secuencial (ORD-000001, ORD-000002...), cualquier visitante podía
--   enumerar pedidos ajenos probando números consecutivos. Esta migración
--   agrega un segundo factor: orders.customer_document debe coincidir
--   también.
--
-- Por qué DROP + CREATE en vez de solo CREATE OR REPLACE:
--   Postgres identifica una función por nombre + tipos de parámetros. Un
--   CREATE OR REPLACE con una firma distinta (acá se agrega un parámetro)
--   no reemplaza la función vieja: crea una función SOBRECARGADA nueva y
--   deja la de un solo parámetro intacta y ejecutable — exactamente el
--   agujero de seguridad que esta migración busca cerrar. Por eso primero
--   se hace DROP FUNCTION explícito de la firma vieja.
--
-- Por qué una única consulta (sin buscar primero por referencia):
--   Si el pedido existiera y solo se comparara el documento después (dos
--   pasos), un atacante podría inferir por temporización o por un mensaje
--   distinto que la referencia sí existe aunque el documento esté mal.
--   Acá reference y customer_document se filtran en el MISMO WHERE de la
--   MISMA consulta (una sola sentencia SQL, con los items agregados vía
--   LATERAL JOIN en la misma sentencia): o coinciden los dos o no hay
--   fila, sin paso intermedio que pueda filtrar información.
--
-- Columnas expuestas (sin cambios de intención, ver migración anterior):
--   Sigue sin incluir profile_id, ids internos, customer_email/document,
--   ni nada de `payment`. Esta migración además QUITA shipping_address,
--   shipping_complement y shipping_notes del whitelist — la UI pública ya
--   no muestra la dirección exacta (solo departamento/municipio), así que
--   esas columnas ni siquiera se seleccionan: el enmascarado real de
--   nombre/teléfono/documento del destinatario ocurre en la capa de
--   presentación (ver lib/utils/mask_personal_data.ts), no acá, porque sí
--   necesitan viajar completos hasta el servidor de Next.js para poder
--   enmascararse de forma consistente con el resto de la UI — pero la
--   dirección exacta no se necesita en ninguna forma, ni completa ni
--   enmascarada, así que se elimina en el origen.
-- ============================================================

BEGIN;

DROP FUNCTION IF EXISTS public.get_order_tracking(TEXT);

CREATE FUNCTION public.get_order_tracking(p_reference TEXT, p_customer_document TEXT)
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
