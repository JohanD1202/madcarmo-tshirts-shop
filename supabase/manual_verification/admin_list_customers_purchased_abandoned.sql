-- ============================================================
-- Verificación manual — admin_list_customers:
--   "Finalizaron compra sin cuenta", "Carrito abandonado", "Mostrar Todos"
--   + identidad / deduplicación
-- (sobre 20260923000000_admin_customers_purchased_abandoned_showall.sql)
-- ============================================================
-- NO es una migración. Pégalo COMPLETO en el SQL Editor de Supabase DESPUÉS
-- de aplicar 20260923000000. TODO (funciones auxiliares incluidas) corre
-- dentro de un único BEGIN ... ROLLBACK: crea datos de prueba (incluido un
-- usuario de auth.users sintético), verifica la RPC con ASSERT y NO
-- persiste nada. Si algún ASSERT falla, verás el mensaje y el ROLLBACK
-- igual limpia todo.
--
-- AISLAMIENTO DE DATOS REALES: cada llamada a admin_list_customers pasa
-- p_search => v_sfx (el sufijo aleatorio de 8 hex que llevan TODOS los
-- emails sintéticos de esta corrida). La RPC filtra por email ILIKE
-- '%p_search%', así que el universo devuelto queda acotado a las ~11
-- identidades de prueba, sin importar cuántos usuarios/suscriptores reales
-- tenga la base. Con p_search => NULL, "Mostrar Todos" devuelve TODA la
-- base ordenada por source_group (los auth.users reales, grupo 0, van
-- primero) y p_limit => 1000 dejaba fuera de la página a los contactos
-- sintéticos de grupo 1/2/3 (newsletter/invitado/carrito): SELECT ... INTO
-- no encontraba fila, FOUND quedaba en false y v_row conservaba el valor
-- de la asersión anterior -> falsos fallos tipo "3b pending en show_all".
--
-- Firma posicional de la RPC:
--   admin_list_customers(
--     p_search, p_include_auth_newsletter, p_include_authenticated,
--     p_include_newsletter, p_include_admins, p_include_purchased_no_account,
--     p_include_abandoned_cart, p_include_all, p_abandoned_after_hours,
--     p_limit, p_offset)
-- ============================================================

BEGIN;

-- ---- helpers (se revierten con el ROLLBACK) ----
CREATE FUNCTION _v_order(p_pid UUID, p_email TEXT, p_name TEXT, p_phone TEXT, p_status TEXT)
RETURNS VOID LANGUAGE sql AS $fn$
  INSERT INTO public.orders (
    profile_id, recipient_name, shipping_department, shipping_city, shipping_address,
    shipping_neighborhood, shipping_phone, customer_name, customer_email, customer_document,
    customer_phone, subtotal, discount, shipping_cost, total, status
  ) VALUES (
    p_pid, COALESCE(p_name, 'Destinatario'), 'Antioquia', 'Medellín', 'Calle 1', 'Centro',
    COALESCE(p_phone, '3000000000'), p_name, p_email, '123', p_phone, 1000, 0, 0, 1000, p_status
  );
$fn$;

CREATE FUNCTION _v_attempt(p_pid UUID, p_email TEXT, p_name TEXT, p_phone TEXT, p_status TEXT, p_updated TIMESTAMPTZ)
RETURNS VOID LANGUAGE sql AS $fn$
  INSERT INTO public.payment_attempts (
    id, reference, profile_id, status, checkout_payload, amount_in_cents, currency, created_at, updated_at
  ) VALUES (
    gen_random_uuid(), 'v-ref-' || substr(md5(random()::text), 1, 14), p_pid, p_status,
    jsonb_build_object('customer_email', p_email, 'customer_name', p_name, 'customer_phone', p_phone),
    1000, 'COP', p_updated, p_updated
  );
$fn$;

CREATE FUNCTION _v_authuser(p_email TEXT)
RETURNS UUID LANGUAGE plpgsql AS $fn$
DECLARE v_id UUID := gen_random_uuid();
BEGIN
  INSERT INTO auth.users (
    id, instance_id, aud, role, email, encrypted_password,
    email_confirmed_at, created_at, updated_at, raw_app_meta_data, raw_user_meta_data
  ) VALUES (
    v_id, '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
    p_email, crypt('verifpw', gen_salt('bf')), NOW(), NOW(), NOW(), '{}'::jsonb, '{}'::jsonb
  );
  RETURN v_id;  -- el trigger handle_new_user ya creó profiles(id, role='customer')
END $fn$;

-- ---- escenarios + asserts ----
DO $$
DECLARE
  v_sfx           TEXT := substr(md5(random()::text), 1, 8);
  v_guest         TEXT := 'v-guest-'  || v_sfx || '@example.com';
  v_guest_news    TEXT := 'v-gn-'     || v_sfx || '@example.com';
  v_guest_becomes TEXT := 'v-become-' || v_sfx || '@example.com';
  v_nl_pending    TEXT := 'v-pend-'   || v_sfx || '@example.com';
  v_nl_unsub      TEXT := 'v-unsub-'  || v_sfx || '@example.com';
  v_nl_confirmed  TEXT := 'v-conf-'   || v_sfx || '@example.com';
  v_ab_guest      TEXT := 'v-abg-'    || v_sfx || '@example.com';
  v_ab_recent     TEXT := 'v-abr-'    || v_sfx || '@example.com';
  v_ab_then_buy   TEXT := 'v-abb-'    || v_sfx || '@example.com';
  v_auth_email    TEXT := 'v-auth-'   || v_sfx || '@example.com';
  v_multi         TEXT := 'v-multi-'  || v_sfx || '@example.com';
  v_auth_id       UUID;
  v_becomes_id    UUID;
  v_n             INT;
  v_row           RECORD;
BEGIN
  -- SETUP
  v_auth_id := _v_authuser(v_auth_email);
  UPDATE public.profiles SET first_name='Auth', last_name='Verif', phone='3009998877' WHERE id=v_auth_id;

  PERFORM _v_order(NULL, v_guest, 'Guest Simple', '3000000001', 'confirmed');

  PERFORM _v_order(NULL, v_guest_news, 'Guest News', '3000000002', 'confirmed');
  INSERT INTO public.newsletter_subscribers (email, status, confirmed_at, name)
  VALUES (v_guest_news, 'confirmed', NOW(), 'Guest News');

  PERFORM _v_order(NULL, v_guest_becomes, 'Will Register', '3000000003', 'confirmed');
  v_becomes_id := _v_authuser(v_guest_becomes);   -- crea cuenta DESPUÉS de la compra
  -- Cuenta con nombre propio pero SIN teléfono: el del pedido histórico debe
  -- sobrevivir a la consolidación en "Mostrar Todos" (dedup por campo).
  UPDATE public.profiles SET first_name='Registrado', last_name=NULL, phone=NULL
  WHERE id=v_becomes_id;

  INSERT INTO public.newsletter_subscribers (email, status, name) VALUES (v_nl_pending, 'pending', 'NL Pending');
  INSERT INTO public.newsletter_subscribers (email, status, name, unsubscribed_at) VALUES (v_nl_unsub, 'unsubscribed', 'NL Unsub', NOW());
  INSERT INTO public.newsletter_subscribers (email, status, confirmed_at, name) VALUES (v_nl_confirmed, 'confirmed', NOW(), 'NL Confirmed');

  PERFORM _v_attempt(NULL, v_ab_guest,  'Ab Guest',  '3000000004', 'pending',  NOW() - INTERVAL '72 hours');
  PERFORM _v_attempt(NULL, v_ab_recent, 'Ab Recent', '3000000005', 'pending',  NOW() - INTERVAL '1 hour');
  PERFORM _v_attempt(NULL, v_ab_then_buy, 'Ab Then Buy', '3000000006', 'declined', NOW() - INTERVAL '72 hours');
  PERFORM _v_order(NULL, v_ab_then_buy, 'Ab Then Buy', '3000000006', 'confirmed');
  PERFORM _v_attempt(v_auth_id, v_auth_email, 'Auth Verif', '3009998877', 'pending', NOW() - INTERVAL '72 hours');

  -- misma identidad invitada en 3 fuentes: order (teléfono, sin nombre) + newsletter (nombre) + attempt viejo
  PERFORM _v_order(NULL, v_multi, NULL, '3000000007', 'confirmed');
  INSERT INTO public.newsletter_subscribers (email, status, confirmed_at, name) VALUES (v_multi, 'confirmed', NOW(), 'Multi Source');
  PERFORM _v_attempt(NULL, v_multi, 'Multi Source', NULL, 'pending', NOW() - INTERVAL '90 hours');

  -- ============ ASSERTS ============
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,true,false,false,false,false,false,24,1000,0) WHERE lower(email)=v_auth_email)=1, '1a authenticated';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_auth_email)=1, '1b authenticated en show_all';

  SELECT * INTO v_row FROM public.admin_list_customers(v_sfx,false,false,true,false,false,false,false,24,1000,0) WHERE lower(email)=v_nl_confirmed;
  ASSERT FOUND AND v_row.newsletter_subscribed, '2a newsletter confirmado en (C)';
  ASSERT (SELECT newsletter_subscribed FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_nl_confirmed), '2b confirmado news=true en show_all';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,true,false,false,false,false,24,1000,0) WHERE lower(email)=v_nl_pending)=0, '3a pending NO en (C)';
  SELECT * INTO v_row FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_nl_pending;
  ASSERT FOUND AND NOT v_row.newsletter_subscribed, '3b pending en show_all con news=false';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,true,false,false,false,false,24,1000,0) WHERE lower(email)=v_nl_unsub)=0, '4a unsubscribed NO en (C)';
  SELECT * INTO v_row FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_nl_unsub;
  ASSERT FOUND AND NOT v_row.newsletter_subscribed, '4b unsubscribed en show_all con news=false';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,true,false,false,24,1000,0) WHERE lower(email)=v_guest)=1, '5a comprador invitado en purchased_no_account';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,true,false,24,1000,0) WHERE lower(email)=v_guest)=0, '5b comprador invitado NO en abandoned_cart';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_guest)=1, '5c comprador invitado en show_all';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,true,false,false,24,1000,0) WHERE lower(email)=v_guest_news)=0, '6a invitado+newsletter NO en purchased_no_account';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,true,false,false,false,false,24,1000,0) WHERE lower(email)=v_guest_news)=1, '6b invitado+newsletter SÍ en (C)';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,true,false,false,24,1000,0) WHERE lower(email)=v_guest_becomes)=0, '7a invitado con cuenta posterior NO en purchased_no_account';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,true,false,false,false,false,false,24,1000,0) WHERE lower(email)=v_guest_becomes)=1, '7b invitado con cuenta posterior aparece como autenticado';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_guest_becomes)=1, '7c invitado con cuenta posterior UNA fila en show_all';
  -- 7d/7e: la consolidación invitado->cuenta no debe perder datos del pedido.
  -- Auth aporta nombre (prioridad por source_group), el pedido aporta el
  -- teléfono que Auth no tiene. Sigue siendo UNA sola fila.
  SELECT * INTO v_row FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_guest_becomes;
  ASSERT FOUND AND v_row.phone='3000000003', format('7d teléfono del pedido histórico perdido al consolidar: %s', v_row.phone);
  ASSERT v_row.full_name IS NOT NULL, format('7e nombre perdido al consolidar: %s', v_row.full_name);

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,true,false,24,1000,0) WHERE lower(email)=v_ab_guest)=1, '8a carrito abandonado invitado en abandoned_cart';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_ab_guest)=1, '8b carrito abandonado invitado en show_all';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,true,false,24,1000,0) WHERE lower(email)=v_ab_recent)=0, '9a carrito reciente NO en abandoned_cart';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_ab_recent)=1, '9b carrito reciente SÍ en show_all';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,false,false,false,false,true,false,24,1000,0) WHERE lower(email)=v_ab_then_buy)=0, '10 carrito->compra NO en abandoned_cart';

  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_sfx,false,true,false,false,false,true,false,24,1000,0) WHERE lower(email)=v_auth_email)=1, '11 autenticado + carrito abandonado -> 1 fila';

  SELECT * INTO v_row FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_multi;
  ASSERT FOUND, '12a identidad multi-fuente en show_all';
  SELECT count(*) INTO v_n FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_multi;
  ASSERT v_n=1, format('12b identidad multi-fuente duplicada (%s)', v_n);
  ASSERT v_row.full_name='Multi Source', format('12c nombre perdido: %s', v_row.full_name);
  ASSERT v_row.phone='3000000007', format('12d teléfono perdido: %s', v_row.phone);
  ASSERT v_row.newsletter_subscribed, '12e newsletter_subscribed debería ser true (bool_or)';
  ASSERT v_row.role IS NULL, '12f no debería tener rol';

  SELECT count(*) INTO v_n FROM public.admin_list_customers(v_sfx,false,true,true,false,false,false,false,24,1000,0) WHERE lower(email)=v_auth_email;
  ASSERT v_n=1, format('13 authenticated + newsletter duplica al autenticado (%s)', v_n);

  ASSERT (SELECT count(*) FROM public.admin_list_customers('Multi Source',false,false,false,false,false,false,true,24,1000,0) WHERE lower(email)=v_multi)=1, '14a búsqueda por nombre';
  ASSERT (SELECT count(*) FROM public.admin_list_customers(v_guest,false,false,false,false,true,false,false,24,1000,0))=1, '14b búsqueda por email';

  -- total_count = count(*) OVER() ANTES del LIMIT, DESPUÉS de la búsqueda.
  -- Acotado a v_sfx = las 11 identidades sintéticas de esta corrida:
  -- v_auth, v_guest_becomes (auth+pedido consolidados), v_guest, v_guest_news,
  -- v_nl_pending, v_nl_unsub, v_nl_confirmed, v_ab_guest, v_ab_recent,
  -- v_ab_then_buy, v_multi. Con p_limit => 1 se comprueba que total_count NO
  -- depende del tamaño de página.
  SELECT total_count INTO v_n FROM public.admin_list_customers(v_sfx,false,false,false,false,false,false,true,24,1,0) LIMIT 1;
  ASSERT v_n = 11, format('15 total_count (%s) != 11 identidades sintéticas esperadas', v_n);

  RAISE NOTICE 'TODOS LOS ASSERTS OK (show_all total_count=%). Se revierte con ROLLBACK.', v_n;
END $$;

DROP FUNCTION _v_order(UUID, TEXT, TEXT, TEXT, TEXT);
DROP FUNCTION _v_attempt(UUID, TEXT, TEXT, TEXT, TEXT, TIMESTAMPTZ);
DROP FUNCTION _v_authuser(TEXT);

ROLLBACK;
