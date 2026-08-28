-- ============================================================
-- Verificación manual — Fase 0 del carrito server-side (esquema)
-- ============================================================
-- Este archivo NO es una migración (no vive en supabase/migrations, no lo
-- ejecuta el CLI de Supabase). Es un script para pegar en el SQL Editor de
-- tu proyecto Supabase DESPUÉS de aplicar:
--   20260926000000_cart_server_phase0_schema.sql
--
-- No hay infraestructura de tests SQL (pgTAP) ni Supabase local en este
-- repo — `npm run test` (vitest) solo cubre lógica TypeScript. Este script
-- es el reemplazo práctico para verificar el comportamiento real de
-- Postgres (CHECKs, índices únicos parciales, FK ON DELETE CASCADE, RLS).
--
-- Corre TODO el bloque de una sola vez: está envuelto en una transacción
-- que termina en ROLLBACK, así que NO deja datos de prueba (los RAISE
-- NOTICE sí quedan visibles en el panel de resultados). Si un ASSERT
-- falla, la transacción aborta y verás el mensaje de error — nada se
-- persiste igualmente.
--
-- Precondiciones de datos:
--   * Al menos un profile en public.profiles (para las pruebas de FK).
--   * Al menos un profile con role = 'admin' (para la Sección 2, RLS).
-- No se usan datos reales de producto: product_id / variant_id son UUIDs
-- aleatorios (cart_items.product_id es una referencia blanda sin FK).
--
-- Cubre:
--   Sección 1 (como postgres/service, sin RLS):
--     - Identidad: carrito autenticado válido, carrito visitante válido,
--       sin identidad rechazado, ambas identidades rechazado.
--     - Unicidad: 2º carrito active por profile_id / guest_token
--       rechazado; múltiples carritos históricos no-active permitidos.
--     - Items: requiere carrito (FK), quantity <= 0 rechazado, línea
--       duplicada rechazada, variantes/tallas/productos/tipos distintos
--       coexisten, líneas NULL/NULL iguales tratadas como la misma,
--       ON DELETE CASCADE.
--     - Integridad: RLS habilitada, CHECKs, índices, FK CASCADE.
--   Sección 2 (cambiando de rol):
--     - authenticated no-admin: no ve carritos, no puede insertarlos.
--     - anon: no ve carritos.
--     - admin: ve los carritos (policy de SELECT) pero NO puede escribir
--       directo (no hay policy de INSERT/UPDATE/DELETE para nadie).
-- ============================================================

BEGIN;

-- ============================================================
-- SECCIÓN 1 — identidad / unicidad / items / integridad
-- ============================================================
DO $$
DECLARE
  v_profile     UUID;
  v_cart_auth   UUID;
  v_cart_guest  UUID;
  v_line_id     UUID;
  v_p1          UUID := gen_random_uuid();
  v_p2          UUID := gen_random_uuid();
  v_p3          UUID := gen_random_uuid();
  v_v1          UUID := gen_random_uuid();
  v_v2          UUID := gen_random_uuid();
  v_count       INT;
  v_checks      INT;
BEGIN
  SELECT id INTO v_profile FROM public.profiles LIMIT 1;
  IF v_profile IS NULL THEN
    RAISE EXCEPTION 'No hay ningún profile en la base — se necesita al menos uno para las pruebas de identidad/FK.';
  END IF;

  -------------------------------------------------------------
  -- Identidad
  -------------------------------------------------------------
  INSERT INTO public.carts (profile_id) VALUES (v_profile) RETURNING id INTO v_cart_auth;
  ASSERT v_cart_auth IS NOT NULL, 'Debe poder crearse un carrito autenticado (profile_id, guest_token NULL).';
  ASSERT (SELECT status   FROM public.carts WHERE id = v_cart_auth) = 'active', 'status por defecto debe ser active.';
  ASSERT (SELECT currency FROM public.carts WHERE id = v_cart_auth) = 'COP',    'currency por defecto debe ser COP.';
  RAISE NOTICE 'OK identidad 1: carrito autenticado creado (%).', v_cart_auth;

  INSERT INTO public.carts (guest_token) VALUES ('phase0-guest-A') RETURNING id INTO v_cart_guest;
  ASSERT v_cart_guest IS NOT NULL, 'Debe poder crearse un carrito de visitante (guest_token, profile_id NULL).';
  RAISE NOTICE 'OK identidad 2: carrito de visitante creado (%).', v_cart_guest;

  BEGIN
    INSERT INTO public.carts DEFAULT VALUES;  -- profile_id NULL + guest_token NULL
    RAISE EXCEPTION 'NO_FAIL: un carrito sin identidad no debería insertarse.';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'OK identidad 3: carrito sin identidad rechazado (carts_exactly_one_identity).';
  END;

  BEGIN
    -- status no-active a propósito: así el único constraint que puede
    -- fallar es carts_exactly_one_identity (no el índice único parcial de
    -- carrito active, que también aplicaría porque v_profile ya tiene uno).
    INSERT INTO public.carts (profile_id, guest_token, status) VALUES (v_profile, 'phase0-guest-B', 'abandoned');
    RAISE EXCEPTION 'NO_FAIL: un carrito con ambas identidades no debería insertarse.';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'OK identidad 4: carrito con ambas identidades rechazado (carts_exactly_one_identity).';
  END;

  -------------------------------------------------------------
  -- Unicidad de carrito active
  -------------------------------------------------------------
  BEGIN
    INSERT INTO public.carts (profile_id) VALUES (v_profile);
    RAISE EXCEPTION 'NO_FAIL: no debe permitirse un segundo carrito active para el mismo profile_id.';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'OK unicidad 1: segundo carrito active por profile_id rechazado.';
  END;

  BEGIN
    INSERT INTO public.carts (guest_token) VALUES ('phase0-guest-A');
    RAISE EXCEPTION 'NO_FAIL: no debe permitirse un segundo carrito active para el mismo guest_token.';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'OK unicidad 2: segundo carrito active por guest_token rechazado.';
  END;

  -- Historial: varios carritos no-active permitidos para la misma identidad.
  INSERT INTO public.carts (profile_id, status) VALUES (v_profile, 'abandoned');
  INSERT INTO public.carts (profile_id, status) VALUES (v_profile, 'converted');
  INSERT INTO public.carts (profile_id, status) VALUES (v_profile, 'merged');
  INSERT INTO public.carts (profile_id, status) VALUES (v_profile, 'abandoned');
  SELECT count(*) INTO v_count FROM public.carts WHERE profile_id = v_profile AND status <> 'active';
  ASSERT v_count = 4, format('Deben coexistir 4 carritos históricos no-active por profile_id; hay %s.', v_count);
  RAISE NOTICE 'OK unicidad 3: % carritos históricos no-active coexisten para el mismo usuario.', v_count;

  INSERT INTO public.carts (guest_token, status) VALUES ('phase0-guest-A', 'abandoned');
  INSERT INTO public.carts (guest_token, status) VALUES ('phase0-guest-A', 'merged');
  SELECT count(*) INTO v_count FROM public.carts WHERE guest_token = 'phase0-guest-A' AND status <> 'active';
  ASSERT v_count = 2, format('Deben coexistir 2 carritos históricos no-active por guest_token; hay %s.', v_count);
  RAISE NOTICE 'OK unicidad 4: % carritos históricos no-active coexisten para el mismo guest_token.', v_count;

  -------------------------------------------------------------
  -- cart_items
  -------------------------------------------------------------
  BEGIN
    INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
    VALUES (gen_random_uuid(), 'tshirt', v_p1, v_v1, 'M', 1);
    RAISE EXCEPTION 'NO_FAIL: cart_items sin un carrito existente no debería insertarse.';
  EXCEPTION WHEN foreign_key_violation THEN
    RAISE NOTICE 'OK items 1: cart_items requiere un carrito (FK cart_id).';
  END;

  INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
  VALUES (v_cart_auth, 'tshirt', v_p1, v_v1, 'M', 1) RETURNING id INTO v_line_id;
  ASSERT v_line_id IS NOT NULL, 'Debe poder insertarse una línea válida.';
  RAISE NOTICE 'OK items 2: línea válida insertada (%).', v_line_id;

  BEGIN
    INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
    VALUES (v_cart_auth, 'tshirt', v_p2, v_v1, 'M', 0);
    RAISE EXCEPTION 'NO_FAIL: quantity = 0 no debería insertarse.';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'OK items 3a: quantity = 0 rechazado.';
  END;

  BEGIN
    INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
    VALUES (v_cart_auth, 'tshirt', v_p2, v_v1, 'M', -3);
    RAISE EXCEPTION 'NO_FAIL: quantity < 0 no debería insertarse.';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'OK items 3b: quantity < 0 rechazado.';
  END;

  BEGIN
    -- Misma línea que "items 2": (cart, tshirt, p1, v1, 'M').
    INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
    VALUES (v_cart_auth, 'tshirt', v_p1, v_v1, 'M', 2);
    RAISE EXCEPTION 'NO_FAIL: no debe permitirse duplicar la misma línea en un carrito.';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'OK items 4: línea duplicada exacta rechazada (cart_items_unique_line).';
  END;

  -- Distinta variante / talla / producto / product_type: coexisten.
  INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
  VALUES (v_cart_auth, 'tshirt', v_p1, v_v2, 'M', 1);   -- distinta variante
  INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
  VALUES (v_cart_auth, 'tshirt', v_p1, v_v1, 'L', 1);   -- distinta talla
  INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
  VALUES (v_cart_auth, 'tshirt', v_p2, v_v1, 'M', 1);   -- distinto producto
  INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
  VALUES (v_cart_auth, 'cap',    v_p1, v_v1, 'M', 1);   -- distinto product_type
  SELECT count(*) INTO v_count FROM public.cart_items WHERE cart_id = v_cart_auth;
  ASSERT v_count = 5, format('Deben coexistir 5 líneas distintas; hay %s.', v_count);
  RAISE NOTICE 'OK items 5: variantes/tallas/productos/tipos distintos coexisten (% líneas).', v_count;

  -- Índice COALESCE: dos líneas con variant_id y size NULL son "la misma".
  INSERT INTO public.cart_items (cart_id, product_type, product_id, quantity)
  VALUES (v_cart_auth, 'combo', v_p3, 1);
  BEGIN
    INSERT INTO public.cart_items (cart_id, product_type, product_id, quantity)
    VALUES (v_cart_auth, 'combo', v_p3, 1);
    RAISE EXCEPTION 'NO_FAIL: dos líneas con variant_id/size NULL iguales no deberían coexistir.';
  EXCEPTION WHEN unique_violation THEN
    RAISE NOTICE 'OK items 6: líneas NULL/NULL iguales tratadas como la misma (índice COALESCE).';
  END;

  -- ON DELETE CASCADE.
  SELECT count(*) INTO v_count FROM public.cart_items WHERE cart_id = v_cart_auth;
  ASSERT v_count = 6, format('Precondición: 6 líneas antes de borrar el carrito; hay %s.', v_count);
  DELETE FROM public.carts WHERE id = v_cart_auth;
  SELECT count(*) INTO v_count FROM public.cart_items WHERE cart_id = v_cart_auth;
  ASSERT v_count = 0, 'Borrar el carrito debe borrar sus líneas (ON DELETE CASCADE).';
  RAISE NOTICE 'OK items 7: ON DELETE CASCADE elimina las líneas del carrito borrado.';

  -------------------------------------------------------------
  -- Integridad: constraints / índices / FK / RLS
  -------------------------------------------------------------
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.carts'::regclass),
    'RLS debe estar habilitada en public.carts.';
  ASSERT (SELECT relrowsecurity FROM pg_class WHERE oid = 'public.cart_items'::regclass),
    'RLS debe estar habilitada en public.cart_items.';

  ASSERT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'carts_exactly_one_identity'),
    'Falta el CHECK carts_exactly_one_identity.';

  SELECT count(*) INTO v_checks FROM pg_constraint
   WHERE conrelid = 'public.carts'::regclass AND contype = 'c';
  ASSERT v_checks >= 3, format('carts debe tener >= 3 CHECK (identidad, status, currency); hay %s.', v_checks);

  SELECT count(*) INTO v_checks FROM pg_constraint
   WHERE conrelid = 'public.cart_items'::regclass AND contype = 'c';
  ASSERT v_checks >= 2, format('cart_items debe tener >= 2 CHECK (product_type, quantity); hay %s.', v_checks);

  ASSERT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='carts_one_active_per_profile'),
    'Falta el índice único parcial carts_one_active_per_profile.';
  ASSERT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='carts_one_active_per_guest_token'),
    'Falta el índice único parcial carts_one_active_per_guest_token.';
  ASSERT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='cart_items_unique_line'),
    'Falta el índice único cart_items_unique_line.';
  ASSERT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='carts_status_last_activity_idx'),
    'Falta el índice carts_status_last_activity_idx.';

  ASSERT (SELECT confdeltype FROM pg_constraint
           WHERE conrelid='public.cart_items'::regclass AND contype='f'
             AND conname='cart_items_cart_id_fkey') = 'c',
    'La FK cart_items.cart_id debe ser ON DELETE CASCADE.';
  ASSERT (SELECT confdeltype FROM pg_constraint
           WHERE conrelid='public.carts'::regclass AND contype='f'
             AND conname='carts_profile_id_fkey') = 'c',
    'La FK carts.profile_id debe ser ON DELETE CASCADE.';

  RAISE NOTICE 'OK integridad: RLS, CHECKs, índices únicos parciales y FK ON DELETE CASCADE presentes.';
  RAISE NOTICE '=== SECCIÓN 1: TODO OK ===';
END $$;


-- ============================================================
-- SECCIÓN 2 — RLS (cambiando de rol dentro de la misma transacción)
-- ============================================================
-- Datos de prueba visibles para la Sección 2 (creados como postgres).
DO $$
DECLARE v_admin UUID;
BEGIN
  SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' LIMIT 1;
  IF v_admin IS NULL THEN
    RAISE EXCEPTION 'La Sección 2 (RLS) necesita al menos un profile con role = admin en esta base.';
  END IF;

  INSERT INTO public.carts (profile_id)  VALUES (v_admin);
  INSERT INTO public.carts (guest_token) VALUES ('phase0-rls-guest');
  INSERT INTO public.cart_items (cart_id, product_type, product_id, quantity)
  VALUES ((SELECT id FROM public.carts WHERE guest_token = 'phase0-rls-guest'),
          'tshirt', gen_random_uuid(), 1);
END $$;

-- ---- 2a. authenticated que NO es admin: 0 filas, INSERT denegado ----
SELECT set_config('request.jwt.claim.sub', gen_random_uuid()::text, true);
SELECT set_config('request.jwt.claims',
  json_build_object('sub', gen_random_uuid()::text, 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.carts)      = 0, 'RLS: un authenticated no-admin NO debe ver ningún carrito.';
  ASSERT (SELECT count(*) FROM public.cart_items) = 0, 'RLS: un authenticated no-admin NO debe ver ninguna línea.';
  BEGIN
    INSERT INTO public.carts (guest_token) VALUES ('phase0-rls-should-fail');
    RAISE EXCEPTION 'NO_FAIL: un authenticated NO debería poder INSERT en carts.';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'OK RLS 1: authenticated no-admin no ve carritos ni puede insertarlos.';
  END;
END $$;

RESET ROLE;

-- ---- 2b. anon: 0 filas ----
SELECT set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
SET LOCAL ROLE anon;

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.carts)      = 0, 'RLS: anon NO debe ver ningún carrito.';
  ASSERT (SELECT count(*) FROM public.cart_items) = 0, 'RLS: anon NO debe ver ninguna línea.';
  RAISE NOTICE 'OK RLS 2: anon no ve carritos ni líneas.';
END $$;

RESET ROLE;

-- ---- 2c. admin: ve los carritos (SELECT policy) pero NO puede escribir ----
SELECT set_config('request.jwt.claim.sub',
  (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1)::text, true);
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1)::text,
                    'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.carts)      >= 2, 'RLS: un admin debe ver los carritos (policy "admin can view carts").';
  ASSERT (SELECT count(*) FROM public.cart_items) >= 1, 'RLS: un admin debe ver las líneas (policy "admin can view cart_items").';
  BEGIN
    INSERT INTO public.carts (guest_token) VALUES ('phase0-rls-admin-should-fail');
    RAISE EXCEPTION 'NO_FAIL: ni un admin debe poder INSERT directo en carts (no hay policy de escritura).';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'OK RLS 3: admin ve los carritos pero NO puede escribir directo.';
  END;
END $$;

RESET ROLE;

DO $$ BEGIN RAISE NOTICE '=== SECCIÓN 2 (RLS): TODO OK ==='; END $$;
DO $$ BEGIN RAISE NOTICE '=== TODAS LAS VERIFICACIONES DE LA FASE 0 PASARON (se revierte todo con el ROLLBACK) ==='; END $$;

ROLLBACK;
