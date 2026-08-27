-- ============================================================
-- Verificación manual — list_abandoned_cart_attempts_for_mailerlite
-- (sobre 20260924000000_checkout_recovery_and_mailerlite_ecommerce.sql)
-- ============================================================
-- NO es una migración. Pégalo COMPLETO en el SQL Editor de Supabase DESPUÉS
-- de aplicar 20260924000000. Todo corre dentro de un único BEGIN ... ROLLBACK:
-- crea datos de prueba, verifica la RPC con ASSERT y NO persiste nada.
--
-- Fija que la RPC reproduce EXACTAMENTE la definición de "carrito abandonado"
-- de admin_list_customers y no envía de más:
--   - carrito abandonado de invitado  -> SÍ
--   - carrito reciente (< ventana)     -> NO
--   - identidad que ya compró          -> NO
--   - identidad con intento approved   -> NO
--   - intento en stock_conflict        -> NO
--   - ya enviado (sent_at)             -> NO
--   - reintentos agotados (attempts>=5)-> NO
--   - una sola fila por identidad (intento no convertido más reciente)
-- ============================================================

BEGIN;

CREATE FUNCTION _v_attempt(p_pid UUID, p_email TEXT, p_status TEXT, p_updated TIMESTAMPTZ, p_order UUID DEFAULT NULL)
RETURNS UUID LANGUAGE sql AS $fn$
  INSERT INTO public.payment_attempts (
    id, reference, profile_id, status, order_id, checkout_payload, amount_in_cents, currency, created_at, updated_at
  ) VALUES (
    gen_random_uuid(), 'v-ref-' || substr(md5(random()::text), 1, 14), p_pid, p_status, p_order,
    jsonb_build_object(
      'customer_email', p_email, 'customer_name', 'V Test', 'customer_phone', '3000000000',
      'total', 59900,
      'items', jsonb_build_array(jsonb_build_object(
        'variant_id', gen_random_uuid()::text, 'product_id', gen_random_uuid()::text,
        'product_type', 'tshirt', 'quantity', 1, 'unit_price', 59900,
        'product_name', 'Camiseta V', 'color', 'Negro', 'size', 'M',
        'image_url', 'https://cdn/x.webp', 'product_reference', 'MDC-0001'
      ))
    ),
    59900, 'COP', p_updated, p_updated
  )
  RETURNING id;
$fn$;

CREATE FUNCTION _v_order(p_email TEXT)
RETURNS VOID LANGUAGE sql AS $fn$
  INSERT INTO public.orders (
    profile_id, recipient_name, shipping_department, shipping_city, shipping_address,
    shipping_neighborhood, shipping_phone, customer_name, customer_email, customer_document,
    customer_phone, subtotal, discount, shipping_cost, total, status
  ) VALUES (
    NULL, 'Dest', 'Antioquia', 'Medellín', 'Calle 1', 'Centro', '3000000000',
    'V Test', p_email, '123', '3000000000', 59900, 0, 0, 59900, 'confirmed'
  );
$fn$;

DO $$
DECLARE
  v_sfx        TEXT := substr(md5(random()::text), 1, 8);
  v_abandoned  TEXT := 'v-ab-'      || v_sfx || '@example.com';
  v_recent     TEXT := 'v-recent-'  || v_sfx || '@example.com';
  v_bought     TEXT := 'v-bought-'  || v_sfx || '@example.com';
  v_approved   TEXT := 'v-appr-'    || v_sfx || '@example.com';
  v_conflict   TEXT := 'v-conf-'    || v_sfx || '@example.com';
  v_sent       TEXT := 'v-sent-'    || v_sfx || '@example.com';
  v_exhausted  TEXT := 'v-exh-'     || v_sfx || '@example.com';
  v_multi      TEXT := 'v-multi-'   || v_sfx || '@example.com';
  v_id         UUID;
  v_multi_new  UUID;
  v_n          INT;
BEGIN
  -- abandonado clásico: intento viejo, sin order, sin approved
  PERFORM _v_attempt(NULL, v_abandoned, 'pending', NOW() - INTERVAL '72 hours');

  -- reciente: dentro de la ventana de 24 h
  PERFORM _v_attempt(NULL, v_recent, 'pending', NOW() - INTERVAL '1 hour');

  -- compró después: intento viejo + order no cancelado con el mismo email
  PERFORM _v_attempt(NULL, v_bought, 'pending', NOW() - INTERVAL '72 hours');
  PERFORM _v_order(v_bought);

  -- pagó: intento viejo 'pending' + otro intento 'approved' de la misma identidad
  PERFORM _v_attempt(NULL, v_approved, 'pending',  NOW() - INTERVAL '72 hours');
  PERFORM _v_attempt(NULL, v_approved, 'approved', NOW() - INTERVAL '70 hours');

  -- stock_conflict: el pago ocurrió, requiere revisión -> NO es carrito abandonado
  PERFORM _v_attempt(NULL, v_conflict, 'stock_conflict', NOW() - INTERVAL '72 hours');

  -- ya enviado a MailerLite
  v_id := _v_attempt(NULL, v_sent, 'pending', NOW() - INTERVAL '72 hours');
  INSERT INTO public.mailerlite_abandoned_cart_events (payment_attempt_id, attempts, sent_at)
  VALUES (v_id, 1, NOW() - INTERVAL '1 hour');

  -- reintentos agotados
  v_id := _v_attempt(NULL, v_exhausted, 'pending', NOW() - INTERVAL '72 hours');
  INSERT INTO public.mailerlite_abandoned_cart_events (payment_attempt_id, attempts)
  VALUES (v_id, 5);

  -- misma identidad, DOS intentos viejos no convertidos -> una sola fila (el más reciente)
  PERFORM _v_attempt(NULL, v_multi, 'pending', NOW() - INTERVAL '90 hours');
  v_multi_new := _v_attempt(NULL, v_multi, 'declined', NOW() - INTERVAL '48 hours');

  -- ================= ASSERTS =================
  ASSERT (SELECT count(*) FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_abandoned) = 1,
         'abandonado de invitado -> SÍ';

  ASSERT (SELECT count(*) FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_recent) = 0,
         'carrito reciente (< ventana) -> NO';

  ASSERT (SELECT count(*) FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_bought) = 0,
         'identidad que ya compró -> NO';

  ASSERT (SELECT count(*) FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_approved) = 0,
         'identidad con intento approved -> NO';

  ASSERT (SELECT count(*) FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_conflict) = 0,
         'stock_conflict -> NO';

  ASSERT (SELECT count(*) FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_sent) = 0,
         'ya enviado (sent_at) -> NO';

  ASSERT (SELECT count(*) FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_exhausted) = 0,
         'reintentos agotados (attempts >= 5) -> NO';

  SELECT count(*) INTO v_n FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
   WHERE lower(checkout_payload->>'customer_email') = v_multi;
  ASSERT v_n = 1, format('una sola fila por identidad (fue %s)', v_n);
  ASSERT (SELECT payment_attempt_id FROM public.list_abandoned_cart_attempts_for_mailerlite(24, 500)
          WHERE lower(checkout_payload->>'customer_email') = v_multi) = v_multi_new,
         'la fila devuelta es el intento no convertido MÁS RECIENTE';

  RAISE NOTICE 'TODOS LOS ASSERTS OK. Se revierte con ROLLBACK.';
END $$;

DROP FUNCTION _v_attempt(UUID, TEXT, TEXT, TIMESTAMPTZ, UUID);
DROP FUNCTION _v_order(TEXT);

ROLLBACK;
