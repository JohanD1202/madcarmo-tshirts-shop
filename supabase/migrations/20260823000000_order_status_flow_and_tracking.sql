-- ============================================================
-- Migration: nuevo flujo de estados de pedido + tracking de envío
-- ============================================================
-- Contexto:
--   Nuevo flujo de estados para pedidos: Confirmado -> Empacado -> Enviado
--   -> Entregado, con Cancelado alcanzable desde Confirmado/Empacado/Enviado.
--   Se elimina 'pending': todo pedido nuevo nace directamente 'confirmed'
--   (ver create_checkout_order más abajo). Se agrega 'packed' (Empacado),
--   estado nuevo entre 'confirmed' y 'shipped' que hoy no existe.
--
-- Alcance:
--   1. orders.status / order_status_history.status: nuevo set de valores
--      permitidos ('confirmed','packed','shipped','delivered','cancelled').
--      Los CHECK existentes se buscan y eliminan dinámicamente (no por
--      nombre fijo): orders.status tiene un CHECK vivo en producción nunca
--      versionado en una migración (ver comentario en
--      lib/constants/order_status.ts), así que no podemos asumir su nombre
--      exacto con certeza.
--   2. Ningún pedido debe quedar en 'pending': se migran a 'confirmed'
--      (no debería haber ninguno hoy — ver 20260822000000_test_data_cleanup —
--      pero la migración es correcta igual si algún día existieran).
--   3. orders: nuevas columnas tracking_number / carrier_info (guía y
--      transportadora), pobladas únicamente al pasar a 'shipped'. No existía
--      ningún campo equivalente (shipping_rates es tarifa por
--      departamento/ciudad, no tracking de un pedido puntual).
--   4. order_status_history: nueva columna notified_at, para poder marcar
--      de forma atómica (mismo patrón que orders.notifications_sent_at, ver
--      20260806000000_order_email_notifications.sql) que ya se envió el
--      correo correspondiente a ESE cambio de estado puntual — evita
--      correos duplicados por doble click/reintento sin depender de
--      detectar si el cliente abrió el correo.
--   5. create_checkout_order: único cambio, el status inicial hardcodeado
--      pasa de 'pending' a 'confirmed'. Firma y resto del cuerpo intactos.
--
-- No incluido a propósito:
--   - Validación de transiciones de estado a nivel de base de datos
--     (trigger/CHECK con la máquina de estados): se mantiene únicamente a
--     nivel de aplicación (lib/orders/order_status_rules.ts +
--     updateOrderStatusAction), igual nivel de rigor que ya tenía
--     updateOrderStatus antes de esta migración (tampoco validaba nada a
--     nivel de base de datos). RLS ya restringe QUIÉN puede actualizar
--     orders.status (solo admin) y no se toca en esta migración.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Nuevo set de estados permitidos
-- ------------------------------------------------------------

-- 1.1 — order_status_history.status: el CHECK original SÍ está versionado
-- (20260726150000_checkout_database_refactor.sql, sin nombre explícito ->
-- Postgres lo nombró automáticamente order_status_history_status_check).
ALTER TABLE public.order_status_history
  DROP CONSTRAINT IF EXISTS order_status_history_status_check;

-- 1.2 — orders.status: CHECK vivo en producción, nunca creado por una
-- migración versionada (ver comentario de cabecera). Se busca por nombre
-- real en el catálogo del sistema en vez de asumirlo, y se elimina
-- cualquiera que encuentre sobre la columna status de orders.
DO $$
DECLARE
  r RECORD;
  status_attnum SMALLINT;
BEGIN
  SELECT attnum INTO status_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.orders'::regclass AND attname = 'status' AND NOT attisdropped;

  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.orders'::regclass
      AND con.contype = 'c'
      AND status_attnum = ANY (con.conkey)
  LOOP
    EXECUTE format('ALTER TABLE public.orders DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

-- 1.3 — Ningún pedido puede quedar en 'pending' (se elimina ese estado).
-- Va ANTES de crear los CHECK nuevos: con el CHECK viejo ya eliminado y el
-- nuevo todavía sin crear, esta fila de transición no puede chocar con
-- ninguno de los dos.
UPDATE public.orders SET status = 'confirmed' WHERE status = 'pending';
UPDATE public.order_status_history SET status = 'confirmed' WHERE status = 'pending';
UPDATE public.order_status_history SET previous_status = 'confirmed' WHERE previous_status = 'pending';

-- 1.4 — CHECK nuevos, con nombre explícito esta vez (para que una futura
-- migración pueda referenciarlos con certeza, a diferencia de lo que había).
ALTER TABLE public.orders
  ADD CONSTRAINT orders_status_check
  CHECK (status IN ('confirmed', 'packed', 'shipped', 'delivered', 'cancelled'));

ALTER TABLE public.order_status_history
  ADD CONSTRAINT order_status_history_status_check
  CHECK (status IN ('confirmed', 'packed', 'shipped', 'delivered', 'cancelled'));

-- previous_status permite NULL (fila de creación del pedido, ver
-- 20260802000000) además de los 5 estados válidos.
ALTER TABLE public.order_status_history
  DROP CONSTRAINT IF EXISTS order_status_history_previous_status_check;

ALTER TABLE public.order_status_history
  ADD CONSTRAINT order_status_history_previous_status_check
  CHECK (previous_status IS NULL OR previous_status IN ('confirmed', 'packed', 'shipped', 'delivered', 'cancelled'));


-- ------------------------------------------------------------
-- 2. Tracking de envío (guía + transportadora)
-- ------------------------------------------------------------
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS tracking_number TEXT,
  ADD COLUMN IF NOT EXISTS carrier_info    TEXT;

COMMENT ON COLUMN public.orders.tracking_number IS 'Número de guía/orden de la transportadora. Se completa únicamente al pasar el pedido a shipped (ver updateOrderStatus en lib/services/orders_service.ts); NULL antes de eso.';
COMMENT ON COLUMN public.orders.carrier_info    IS 'Nombre de la transportadora, y opcionalmente link de seguimiento u otra info libre (texto, no estructurado). Se completa junto con tracking_number.';


-- ------------------------------------------------------------
-- 3. Idempotencia del correo por cambio de estado
-- ------------------------------------------------------------
ALTER TABLE public.order_status_history
  ADD COLUMN IF NOT EXISTS notified_at TIMESTAMPTZ;

COMMENT ON COLUMN public.order_status_history.notified_at IS 'Momento en que se envió (o se intentó enviar) el correo correspondiente a ESTE cambio de estado puntual. NULL = todavía no. Guarda atómica (UPDATE ... WHERE notified_at IS NULL) para no enviar el mismo correo dos veces ante doble click/reintento — mismo patrón que orders.notifications_sent_at (ver 20260806000000_order_email_notifications.sql), pero por transición individual en vez de por pedido completo, porque un mismo pedido pasa por varias transiciones que notifican cada una por separado.';


-- ------------------------------------------------------------
-- 4. create_checkout_order: status inicial 'confirmed' en vez de 'pending'
-- ------------------------------------------------------------
-- Misma firma exacta que la versión vigente (20260806000000), así que
-- CREATE OR REPLACE alcanza — no hace falta DROP FUNCTION primero. Único
-- cambio real: el literal 'pending' -> 'confirmed' en el INSERT de orders.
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
    p_subtotal, p_discount, 0, p_total, 'confirmed'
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

COMMENT ON FUNCTION public.create_checkout_order IS 'Crea orders + order_items + payment en una sola transacción (checkout, previo a integración de pasarela). SECURITY DEFINER: profile_id siempre sale de auth.uid(), nunca de un parámetro, para que un pedido no pueda crearse a nombre de otro usuario. Status inicial: confirmed (payment.status sigue en pending — la integración de pago real todavía no existe, ver Wompi).';


-- ------------------------------------------------------------
-- 5. Validación final
-- ------------------------------------------------------------
DO $$
DECLARE
  v_pending_orders INT;
  v_pending_history INT;
BEGIN
  SELECT COUNT(*) INTO v_pending_orders FROM public.orders WHERE status = 'pending';
  SELECT COUNT(*) INTO v_pending_history FROM public.order_status_history WHERE status = 'pending';

  IF v_pending_orders > 0 OR v_pending_history > 0 THEN
    RAISE EXCEPTION 'Migración abortada: quedan % orders y % order_status_history en pending', v_pending_orders, v_pending_history;
  END IF;
END $$;

COMMIT;
