-- ============================================================
-- Migration: soporte para correos automáticos de pedido
-- ============================================================
-- Contexto:
--   1. BUG encontrado: orders.customer_email existe desde
--      20260802000000_orders_payment_structure_improvement.sql (con
--      backfill desde auth.users), pero create_checkout_order nunca lo
--      escribe en pedidos nuevos — el checkout SÍ captura el correo
--      (CheckoutCustomer.email, validado en checkout_validation.ts), solo
--      que buildCreateCheckoutOrderParams nunca lo incluía en el payload
--      de la RPC. Resultado: todo pedido creado desde el checkout queda
--      con customer_email NULL. Se corrige agregando el parámetro
--      p_customer_email y guardándolo en el INSERT (normalizado con
--      NULLIF(TRIM(...), '') y validado como requerido — ver guarda nueva
--      junto a v_profile_id/p_items dentro de la función — porque, a
--      diferencia de los demás parámetros opcionales de esta función, este
--      es el destino del correo de confirmación al comprador).
--
--   2. notifications_sent_at (nueva columna en orders): guarda de
--      idempotencia para el envío de correos de confirmación/notificación.
--      El "claim" se hace con un UPDATE ... WHERE notifications_sent_at IS
--      NULL ... RETURNING desde código de aplicación (ver
--      lib/notifications/order_notifications_service.ts) — atómico a nivel
--      de fila en Postgres, así que dos intentos concurrentes de notificar
--      el mismo pedido nunca envían el correo dos veces.
--
--   3. get_admin_emails(): profiles no tiene columna de email (vive en
--      auth.users, fuera del schema que PostgREST expone incluso con la
--      service_role key). Mismo patrón que get_order_tracking/is_admin: una
--      función SECURITY DEFINER que hace el join profiles + auth.users
--      dentro de Postgres y devuelve solo lo necesario (emails de admins).
--      EXECUTE se otorga únicamente a service_role: ni anon ni
--      authenticated deben poder listar correos de administradores.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. customer_email en create_checkout_order
-- ------------------------------------------------------------
-- Cambia la firma (nuevo parámetro) → DROP + CREATE, mismo criterio que
-- 20260805020000_orders_add_shipping_neighborhood.sql: un CREATE OR
-- REPLACE con firma distinta crearía una función sobrecargada nueva y
-- dejaría la versión anterior (sin customer_email) intacta y ejecutable.
DROP FUNCTION IF EXISTS public.create_checkout_order(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, NUMERIC, NUMERIC, TEXT, JSONB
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
  v_profile_id     UUID := auth.uid();
  v_customer_email TEXT := NULLIF(TRIM(p_customer_email), '');
  v_order_id       UUID;
  v_reference      TEXT;
  v_item           JSONB;
BEGIN
  IF v_profile_id IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para completar tu compra';
  END IF;

  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  -- A diferencia de recipient_document_type/number y shipping_complement/
  -- notes (NULLIF'd porque son opcionales de verdad), customer_email no lo
  -- es: es el destino del correo de confirmación al comprador, el propósito
  -- entero de este parámetro nuevo. El frontend ya lo exige (EMAIL_REGEX en
  -- checkout_validation.ts, revalidado en checkout_order.ts antes de llamar
  -- esta RPC), pero esta función es SECURITY DEFINER y está otorgada a
  -- `authenticated`: alcanzable por POST directo a PostgREST con cualquier
  -- JWT válido, sin pasar por esa validación del cliente. Igual que la
  -- guarda de v_profile_id/p_items de arriba, se falla rápido acá en vez de
  -- dejar guardar un pedido con customer_email vacío o solo espacios.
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

COMMENT ON FUNCTION public.create_checkout_order IS 'Crea orders + order_items + payment en una sola transacción (checkout, previo a integración de pasarela). SECURITY DEFINER: profile_id siempre sale de auth.uid(), nunca de un parámetro, para que un pedido no pueda crearse a nombre de otro usuario.';

REVOKE ALL ON FUNCTION public.create_checkout_order FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_checkout_order TO authenticated;

-- ------------------------------------------------------------
-- 2. Guarda de idempotencia para el envío de correos
-- ------------------------------------------------------------
ALTER TABLE public.orders ADD COLUMN IF NOT EXISTS notifications_sent_at TIMESTAMPTZ;

COMMENT ON COLUMN public.orders.notifications_sent_at IS 'Momento en que se enviaron (o se intentaron enviar) los correos de confirmación/notificación de este pedido. NULL = aún no se ha intentado. Se usa como guarda atómica (UPDATE ... WHERE notifications_sent_at IS NULL) para no enviar los correos dos veces ante reintentos.';

-- ------------------------------------------------------------
-- 3. Emails de administradores, para la notificación de nuevo pedido
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_admin_emails()
RETURNS TABLE (email TEXT)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT u.email
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE p.role = 'admin' AND u.email IS NOT NULL;
$$;

COMMENT ON FUNCTION public.get_admin_emails IS 'Correos de todos los perfiles con role = admin (join contra auth.users, que no es accesible vía PostgREST directamente). Solo pensada para el envío de la notificación de nuevo pedido a administradores desde código de servidor con la service_role key.';

REVOKE ALL ON FUNCTION public.get_admin_emails FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_admin_emails TO service_role;

COMMIT;
