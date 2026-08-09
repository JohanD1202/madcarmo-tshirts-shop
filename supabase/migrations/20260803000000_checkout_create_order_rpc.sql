-- ============================================================
-- Migration: RPC transaccional para crear un pedido desde el checkout
-- ============================================================
-- Contexto:
--   El checkout necesita crear orders + order_items + payment como una
--   sola operación atómica (si algo falla, no debe quedar nada a medias).
--   supabase-js no expone transacciones multi-tabla desde el cliente, así
--   que la única forma real de atomicidad sin mover la lógica a un backend
--   propio es una función Postgres: todo el cuerpo de una función
--   plpgsql se ejecuta dentro de la transacción implícita de la llamada,
--   así que cualquier excepción revierte automáticamente TODO lo que la
--   función ya haya insertado.
--
--   Motivo adicional, no solo atomicidad: `payment` hoy NO tiene ninguna
--   policy de INSERT para el rol customer (solo "customer sees own
--   payment" de SELECT, ver 20260726150000). Un INSERT a `payment` hecho
--   directamente desde el cliente autenticado como comprador sería
--   rechazado por RLS pase lo que pase con la atomicidad. SECURITY
--   DEFINER es indispensable aquí, no una opción de conveniencia.
--
-- Seguridad:
--   SECURITY DEFINER hace que la función corra con los privilegios de su
--   dueño, saltándose RLS en las 3 tablas — por eso el profile_id NUNCA
--   se recibe como parámetro (un cliente malicioso podría mandar el id de
--   otra persona): se toma siempre de auth.uid() dentro de la función, y
--   si no hay sesión, se aborta con una excepción antes de tocar
--   cualquier tabla. EXECUTE se revoca de public/anon y se otorga solo a
--   authenticated, como defensa adicional (aunque el chequeo de auth.uid()
--   ya bloquea a un anónimo igual).
--
-- Alcance (solo esto, nada de lógica de negocio nueva):
--   1. Valida que haya sesión y que el carrito (p_items) no esté vacío.
--   2. Inserta 1 fila en orders (status 'pending', shipping_cost NULL:
--      sin tarifas de envío todavía).
--   3. Inserta 1 fila en order_items por cada elemento de p_items
--      (snapshot ya congelado por el cliente: nombre/color/talla/imagen/
--      precio — la función no recalcula nada, solo persiste).
--   4. Inserta 1 fila en payment (status 'pending', sin ningún campo de
--      proveedor real todavía — Wompi no está integrado).
--   5. Devuelve id/reference del pedido creado.
--
-- No incluido a propósito:
--   - Cálculo de envío, descuentos, validación de stock: nada de eso
--     existe todavía en el proyecto: esta función no lo inventa.
--   - Cambios de RLS: las policies existentes de orders/order_items/
--     payment no se tocan; esta función es un camino alterno explícito
--     (SECURITY DEFINER), no un reemplazo de RLS.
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
  -- Arreglo de items ya armado por el cliente (ver
  -- lib/checkout/checkout_order_payload.ts), cada elemento con las claves
  -- variant_id/product_id/quantity/unit_price/product_name/color/size/
  -- image_url — mismas columnas que order_items, solo que llegan como
  -- JSONB porque plpgsql no acepta un arreglo de filas de una tabla como
  -- parámetro simple vía PostgREST.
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
    p_subtotal, p_discount, NULL, p_total, 'pending'
  )
  -- Columnas del INSERT calificadas con `orders.` (y aquí RETURNING
  -- también) porque RETURNS TABLE (id, reference) crea variables OUT
  -- implícitas llamadas igual que las columnas de la tabla — sin calificar,
  -- `id`/`reference` dentro del cuerpo de la función se resolverían contra
  -- esas variables OUT, no contra las columnas de `orders`.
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

  -- Sin ningún campo de proveedor real todavía (provider_transaction_id,
  -- external_reference, webhook_payload, etc. quedan NULL): no hay
  -- transacción real hasta que exista integración con Wompi.
  INSERT INTO public.payment (order_id, status, amount, provider)
  VALUES (v_order_id, 'pending', p_total, p_payment_provider);

  RETURN QUERY SELECT v_order_id, v_reference;
END;
$$;

COMMENT ON FUNCTION public.create_checkout_order IS 'Crea orders + order_items + payment en una sola transacción (checkout, previo a integración de pasarela). SECURITY DEFINER: profile_id siempre sale de auth.uid(), nunca de un parámetro, para que un pedido no pueda crearse a nombre de otro usuario.';

REVOKE ALL ON FUNCTION public.create_checkout_order FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_checkout_order TO authenticated;

COMMIT;
