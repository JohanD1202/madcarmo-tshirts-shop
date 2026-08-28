-- ============================================================
-- Verificación manual — Fase 1 del carrito server-side (RPCs)
-- ============================================================
-- NO es una migración. Pégalo en el SQL Editor de Supabase DESPUÉS de
-- aplicar:
--   20260926000000_cart_server_phase0_schema.sql
--   20260927000000_cart_server_phase1_rpcs.sql
--   20260928000000_cart_merge_fix_ambiguous_column.sql   <- corrige el
--       error 42702 ("column reference status is ambiguous") en
--       cart_merge_guest_into_account. Sin esta migración, la sección de
--       merge de este script falla.
--   20260929000000_cart_rpcs_execute_privileges.sql      <- revoca EXECUTE
--       a anon/authenticated en las 6 RPC del carrito (Supabase lo concede
--       por defecto; el REVOKE ... FROM PUBLIC de Fase 1 no lo quitaba).
--       Sin esta migración, las comprobaciones de EXECUTE de la Sección 1
--       y la Sección 2 (RLS) fallan.
--
-- Todo corre dentro de una transacción que termina en ROLLBACK: no deja
-- datos de prueba (los RAISE NOTICE sí quedan en el panel de resultados).
--
-- Precondiciones de datos:
--   * >= 1 fila en public.tshirt_variants (para cart_add_item de camiseta).
--   * >= 2 filas en public.profiles (una hace de "usuario A", otra de
--     "usuario B" / admin para la Sección 2).
--   Las pruebas de gorra/combo se omiten con NOTICE si no hay datos.
--
-- Cubre: identidad, add (merge + clamp + coherencia de producto),
-- set_quantity, remove, clear, merge (Caso A / Caso B / idempotencia),
-- timestamps, seguridad (RLS + grants de las RPC).
-- ============================================================

BEGIN;

-- ============================================================
-- SECCIÓN 1 — RPCs (como postgres/service; RLS no aplica)
-- ============================================================
DO $$
DECLARE
  v_tid        UUID;
  v_vid        UUID;
  v_prof_a     UUID;
  v_prof_b     UUID;
  v_cap_id     UUID;
  v_cap_vid    UUID;
  v_combo_id   UUID;
  v_combo_size TEXT;
  v_cart_a     UUID;
  v_cart_g     UUID;
  v_cart_x     UUID;
  v_qty        INT;
  v_count      INT;
  v_status     TEXT;
  v_lines      INT;
  v_ret        UUID;
  v_ok         BOOLEAN;
  v_ts_before  TIMESTAMPTZ;
  v_ts_after   TIMESTAMPTZ;
  v_hash_a     TEXT := 'phase1-hash-guest-A';
  v_hash_b     TEXT := 'phase1-hash-guest-B';
  v_hash_m     TEXT := 'phase1-hash-guest-M';
  v_hash_n     TEXT := 'phase1-hash-guest-N';
BEGIN
  SELECT tv.id, tv.tshirt_id INTO v_vid, v_tid
  FROM public.tshirt_variants tv LIMIT 1;
  IF v_vid IS NULL THEN
    RAISE EXCEPTION 'No hay tshirt_variants — crea al menos una camiseta con variantes.';
  END IF;

  SELECT id INTO v_prof_a FROM public.profiles ORDER BY id LIMIT 1;
  SELECT id INTO v_prof_b FROM public.profiles WHERE id <> v_prof_a ORDER BY id LIMIT 1;
  IF v_prof_a IS NULL OR v_prof_b IS NULL THEN
    RAISE EXCEPTION 'Se necesitan >= 2 profiles para las pruebas de identidad y RLS.';
  END IF;

  -------------------------------------------------------------
  -- Identidad
  -------------------------------------------------------------
  v_cart_a := public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', 2, 10);
  ASSERT v_cart_a IS NOT NULL, 'cart_add_item debía crear el carrito y devolver su id';
  ASSERT (SELECT status FROM public.carts WHERE id = v_cart_a) = 'active', 'el carrito nuevo debe ser active';
  ASSERT (SELECT profile_id FROM public.carts WHERE id = v_cart_a) = v_prof_a, 'el carrito debe pertenecer al profile A';
  ASSERT (SELECT quantity FROM public.cart_items WHERE cart_id = v_cart_a) = 2, 'la línea debía quedar en quantity 2';
  RAISE NOTICE 'OK identidad 1: carrito autenticado creado en la 1ra mutación (%).', v_cart_a;

  v_cart_g := public.cart_add_item(NULL, v_hash_a, 'tshirt', v_tid, v_vid, 'M', 1, 10);
  ASSERT v_cart_g IS NOT NULL AND v_cart_g <> v_cart_a, 'el carrito de invitado debe ser distinto del de la cuenta';
  ASSERT (SELECT guest_token_hash FROM public.carts WHERE id = v_cart_g) = v_hash_a, 'el carrito de invitado debe guardar el hash';
  RAISE NOTICE 'OK identidad 2: carrito de invitado creado (%).', v_cart_g;

  -- cart_get de cada identidad ve SOLO lo suyo.
  SELECT count(*) INTO v_count FROM public.cart_get(v_prof_a, NULL) WHERE item_id IS NOT NULL;
  ASSERT v_count = 1, 'cart_get(profile A) debía devolver 1 línea';
  SELECT count(*) INTO v_count FROM public.cart_get(v_prof_b, NULL) WHERE item_id IS NOT NULL;
  ASSERT v_count = 0, 'cart_get(profile B) NO debe ver el carrito de A';
  SELECT count(*) INTO v_count FROM public.cart_get(NULL, v_hash_b) WHERE item_id IS NOT NULL;
  ASSERT v_count = 0, 'cart_get(guest B) NO debe ver el carrito del guest A';
  RAISE NOTICE 'OK identidad 3: cada identidad solo ve su propio carrito.';

  BEGIN
    PERFORM public.cart_add_item(v_prof_a, v_hash_a, 'tshirt', v_tid, v_vid, 'M', 1, 10);
    RAISE EXCEPTION 'NO_FAIL: cart_add_item con ambas identidades debía fallar';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'NO_FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'OK identidad 4: cart_add_item con ambas identidades rechazado.';
  END;

  BEGIN
    PERFORM public.cart_add_item(NULL, NULL, 'tshirt', v_tid, v_vid, 'M', 1, 10);
    RAISE EXCEPTION 'NO_FAIL: cart_add_item sin identidad debía fallar';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'NO_FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'OK identidad 5: cart_add_item sin identidad rechazado.';
  END;

  -------------------------------------------------------------
  -- add: merge + clamp + coherencia
  -------------------------------------------------------------
  PERFORM public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', 3, 10);
  ASSERT (SELECT quantity FROM public.cart_items WHERE cart_id = v_cart_a AND size = 'M') = 5,
    'add sobre línea existente debía sumar (2 + 3 = 5)';
  RAISE NOTICE 'OK add 1: re-add suma cantidades (5).';

  PERFORM public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', 100, 10);
  ASSERT (SELECT quantity FROM public.cart_items WHERE cart_id = v_cart_a AND size = 'M') = 10,
    'add debía clampear a p_max_quantity (min(5 + 100, 10) = 10)';
  RAISE NOTICE 'OK add 2: clamp de disponibilidad en el merge (10).';

  PERFORM public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'L', 1, 10);
  SELECT count(*) INTO v_count FROM public.cart_items WHERE cart_id = v_cart_a;
  ASSERT v_count = 2, 'una talla distinta debe ser una línea nueva (2 líneas)';
  RAISE NOTICE 'OK add 3: distinta talla -> línea separada.';

  v_ret := public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'XS', 5, 0);
  ASSERT v_ret IS NULL, 'add con clamp a 0 (p_max_quantity = 0) no debe insertar nada';
  ASSERT (SELECT count(*) FROM public.cart_items WHERE cart_id = v_cart_a) = 2, 'no debía crearse una línea en 0';
  RAISE NOTICE 'OK add 4: clamp a 0 -> no persiste línea.';

  BEGIN
    PERFORM public.cart_add_item(v_prof_a, NULL, 'tshirt', gen_random_uuid(), gen_random_uuid(), 'M', 1, NULL);
    RAISE EXCEPTION 'NO_FAIL: cart_add_item con producto/variante inexistente debía fallar';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'NO_FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'OK add 5: combinación producto/variante incoherente rechazada.';
  END;

  -- Coherencia de gorra (si hay datos).
  SELECT cv.cap_id, cv.id INTO v_cap_id, v_cap_vid FROM public.cap_variants cv LIMIT 1;
  IF v_cap_vid IS NOT NULL THEN
    PERFORM public.cart_add_item(NULL, v_hash_a, 'cap', v_cap_id, v_cap_vid, 'U', 1, 10);
    ASSERT (SELECT count(*) FROM public.cart_items ci JOIN public.carts c ON c.id = ci.cart_id
            WHERE c.guest_token_hash = v_hash_a AND ci.product_type = 'cap') = 1,
      'cart_add_item de gorra válida debía insertar la línea';
    RAISE NOTICE 'OK add 6: coherencia de gorra validada.';
  ELSE
    RAISE NOTICE 'SKIP add 6: no hay cap_variants.';
  END IF;

  -- Coherencia de combo (si hay datos).
  SELECT cs.combo_id, cs.size INTO v_combo_id, v_combo_size FROM public.combo_sizes cs LIMIT 1;
  IF v_combo_id IS NOT NULL THEN
    PERFORM public.cart_add_item(NULL, v_hash_a, 'combo', v_combo_id, v_combo_id, v_combo_size, 1, 10);
    ASSERT (SELECT count(*) FROM public.cart_items ci JOIN public.carts c ON c.id = ci.cart_id
            WHERE c.guest_token_hash = v_hash_a AND ci.product_type = 'combo') = 1,
      'cart_add_item de combo válido (variant_id = combo_id, talla habilitada) debía insertar';
    BEGIN
      PERFORM public.cart_add_item(NULL, v_hash_a, 'combo', v_combo_id, gen_random_uuid(), v_combo_size, 1, 10);
      RAISE EXCEPTION 'NO_FAIL: combo con variant_id <> combo_id debía fallar';
    EXCEPTION WHEN raise_exception THEN
      IF SQLERRM LIKE 'NO_FAIL:%' THEN RAISE; END IF;
      RAISE NOTICE 'OK add 7: combo exige variant_id = combo_id.';
    END;
  ELSE
    RAISE NOTICE 'SKIP add 7: no hay combo_sizes.';
  END IF;

  -------------------------------------------------------------
  -- set_quantity
  -------------------------------------------------------------
  v_ok := public.cart_set_quantity(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', 3, NULL);
  ASSERT v_ok AND (SELECT quantity FROM public.cart_items WHERE cart_id = v_cart_a AND size = 'M') = 3,
    'set_quantity > 0 debía actualizar la línea a 3';
  RAISE NOTICE 'OK set 1: quantity > 0 actualiza.';

  v_ok := public.cart_set_quantity(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', 0, NULL);
  ASSERT v_ok AND NOT EXISTS (SELECT 1 FROM public.cart_items WHERE cart_id = v_cart_a AND size = 'M'),
    'set_quantity 0 debía eliminar la línea';
  RAISE NOTICE 'OK set 2: quantity 0 elimina la línea.';

  v_ok := public.cart_set_quantity(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', -5, NULL);
  ASSERT NOT v_ok, 'set_quantity sobre línea inexistente debía devolver FALSE';
  RAISE NOTICE 'OK set 3: negativo / línea ausente -> no-op FALSE.';

  SELECT count(*) INTO v_count FROM public.carts;
  v_ok := public.cart_set_quantity(NULL, 'phase1-hash-none', 'tshirt', v_tid, v_vid, 'M', 3, NULL);
  ASSERT NOT v_ok AND (SELECT count(*) FROM public.carts) = v_count,
    'set_quantity sin carrito NO debe crear uno';
  RAISE NOTICE 'OK set 4: sin carrito -> no-op, no crea carrito.';

  -------------------------------------------------------------
  -- remove
  -------------------------------------------------------------
  v_ok := public.cart_remove_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'L');
  ASSERT v_ok AND NOT EXISTS (SELECT 1 FROM public.cart_items WHERE cart_id = v_cart_a AND size = 'L'),
    'remove debía eliminar exactamente la línea L';
  v_ok := public.cart_remove_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'L');
  ASSERT NOT v_ok, 'remove de una línea ausente -> FALSE';
  RAISE NOTICE 'OK remove: elimina solo la línea correcta, idempotente.';

  -------------------------------------------------------------
  -- clear
  -------------------------------------------------------------
  PERFORM public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', 1, 10);
  PERFORM public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'S', 1, 10);
  v_ok := public.cart_clear(v_prof_a, NULL);
  ASSERT v_ok, 'clear con líneas debía devolver TRUE';
  ASSERT (SELECT count(*) FROM public.cart_items WHERE cart_id = v_cart_a) = 0, 'clear debía vaciar las líneas';
  ASSERT EXISTS (SELECT 1 FROM public.carts WHERE id = v_cart_a AND status = 'active'),
    'clear NO debe borrar la fila carts (sigue active)';
  v_ok := public.cart_clear(v_prof_a, NULL);
  ASSERT NOT v_ok, 'clear sobre carrito vacío -> FALSE';
  RAISE NOTICE 'OK clear: vacía líneas, conserva carts active, idempotente.';

  -------------------------------------------------------------
  -- merge — Caso A (la cuenta no tiene carrito active)
  -------------------------------------------------------------
  PERFORM public.cart_add_item(NULL, v_hash_m, 'tshirt', v_tid, v_vid, 'M', 2, 10);
  PERFORM public.cart_add_item(NULL, v_hash_m, 'tshirt', v_tid, v_vid, 'L', 1, 10);

  SELECT status, merged_lines INTO v_status, v_lines
  FROM public.cart_merge_guest_into_account(v_prof_b, v_hash_m);
  ASSERT v_status = 'reassigned', format('Caso A debía devolver reassigned; devolvió %s', v_status);
  ASSERT EXISTS (
    SELECT 1 FROM public.carts
    WHERE profile_id = v_prof_b AND guest_token_hash IS NULL AND status = 'active'
  ), 'Caso A: el carrito de invitado debe reasignarse a la cuenta (guest_token_hash NULL)';
  ASSERT (SELECT count(*) FROM public.cart_items ci
          JOIN public.carts c ON c.id = ci.cart_id
          WHERE c.profile_id = v_prof_b) = 2, 'Caso A: las 2 líneas deben conservarse';
  RAISE NOTICE 'OK merge A: carrito de invitado reasignado a la cuenta.';

  SELECT status INTO v_status FROM public.cart_merge_guest_into_account(v_prof_b, v_hash_m);
  ASSERT v_status = 'noop', 'Caso A idempotente: segunda llamada -> noop';
  RAISE NOTICE 'OK merge A idempotente: 2da llamada -> noop.';

  -------------------------------------------------------------
  -- merge — Caso B (ambos carritos existen)
  -------------------------------------------------------------
  v_cart_x := public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'M', 1, 10);
  PERFORM public.cart_add_item(NULL, v_hash_n, 'tshirt', v_tid, v_vid, 'M', 2, 10);
  PERFORM public.cart_add_item(NULL, v_hash_n, 'tshirt', v_tid, v_vid, 'L', 3, 10);

  SELECT status, merged_lines INTO v_status, v_lines
  FROM public.cart_merge_guest_into_account(v_prof_a, v_hash_n);
  ASSERT v_status = 'merged', format('Caso B debía devolver merged; devolvió %s', v_status);
  ASSERT (SELECT quantity FROM public.cart_items WHERE cart_id = v_cart_x AND size = 'M') = 3,
    'Caso B: línea compartida suma (1 + 2 = 3)';
  ASSERT (SELECT quantity FROM public.cart_items WHERE cart_id = v_cart_x AND size = 'L') = 3,
    'Caso B: línea solo-invitado se copia (3)';
  ASSERT (SELECT status FROM public.carts WHERE guest_token_hash = v_hash_n) = 'merged',
    'Caso B: el carrito de invitado pasa a status = merged';
  RAISE NOTICE 'OK merge B: fusión línea por línea, guest -> merged.';

  SELECT status INTO v_status FROM public.cart_merge_guest_into_account(v_prof_a, v_hash_n);
  ASSERT v_status = 'noop', 'Caso B idempotente: segunda llamada -> noop';
  ASSERT (SELECT quantity FROM public.cart_items WHERE cart_id = v_cart_x AND size = 'M') = 3,
    'Caso B idempotente: la cuenta no cambia en la 2da llamada';
  RAISE NOTICE 'OK merge B idempotente: 2da llamada -> noop, cuenta intacta.';

  SELECT status, merged_lines INTO v_status, v_lines
  FROM public.cart_merge_guest_into_account(v_prof_b, 'phase1-hash-inexistente');
  ASSERT v_status = 'noop' AND v_lines = 0, 'merge sin carrito de invitado -> noop, 0';

  BEGIN
    PERFORM public.cart_merge_guest_into_account(NULL, v_hash_n);
    RAISE EXCEPTION 'NO_FAIL: merge sin profile_id debía fallar';
  EXCEPTION WHEN raise_exception THEN
    IF SQLERRM LIKE 'NO_FAIL:%' THEN RAISE; END IF;
    RAISE NOTICE 'OK merge: argumentos incompletos rechazados.';
  END;

  -------------------------------------------------------------
  -- timestamps (now() = hora de inicio de transacción en Postgres, así que
  -- se pre-antiguan las filas y se comprueba que la RPC las reescribe a
  -- "ahora" — comparando contra un offset, no contra un valor capturado).
  -------------------------------------------------------------
  UPDATE public.carts SET last_activity_at = now() - INTERVAL '1 hour' WHERE id = v_cart_x;
  PERFORM public.cart_add_item(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'XL', 1, 10);
  SELECT last_activity_at INTO v_ts_after FROM public.carts WHERE id = v_cart_x;
  ASSERT v_ts_after > now() - INTERVAL '1 minute', 'cart_add_item debe actualizar carts.last_activity_at';

  UPDATE public.cart_items SET updated_at = now() - INTERVAL '1 hour'
   WHERE cart_id = v_cart_x AND size = 'XL';
  UPDATE public.carts SET last_activity_at = now() - INTERVAL '1 hour' WHERE id = v_cart_x;
  PERFORM public.cart_set_quantity(v_prof_a, NULL, 'tshirt', v_tid, v_vid, 'XL', 4, NULL);
  SELECT updated_at INTO v_ts_after FROM public.cart_items WHERE cart_id = v_cart_x AND size = 'XL';
  ASSERT v_ts_after > now() - INTERVAL '1 minute', 'cart_set_quantity debe refrescar cart_items.updated_at';
  SELECT last_activity_at INTO v_ts_after FROM public.carts WHERE id = v_cart_x;
  ASSERT v_ts_after > now() - INTERVAL '1 minute', 'cart_set_quantity debe refrescar carts.last_activity_at';
  RAISE NOTICE 'OK timestamps: last_activity_at y updated_at se reescriben en cada mutación.';

  -------------------------------------------------------------
  -- integridad de esquema / grants
  -------------------------------------------------------------
  ASSERT EXISTS (SELECT 1 FROM information_schema.columns
                 WHERE table_schema='public' AND table_name='carts' AND column_name='guest_token_hash'),
    'la columna carts.guest_token_hash debe existir (renombrada en Fase 1)';
  ASSERT NOT EXISTS (SELECT 1 FROM information_schema.columns
                     WHERE table_schema='public' AND table_name='carts' AND column_name='guest_token'),
    'la columna carts.guest_token ya no debe existir';
  ASSERT EXISTS (SELECT 1 FROM pg_indexes WHERE schemaname='public' AND indexname='carts_one_active_per_guest_token_hash'),
    'el índice único parcial debe seguir existiendo con el nuevo nombre';

  -- Las 6 RPCs son SECURITY DEFINER.
  SELECT count(*) INTO v_count FROM pg_proc
   WHERE pronamespace = 'public'::regnamespace
     AND proname IN ('cart_get','cart_add_item','cart_set_quantity','cart_remove_item','cart_clear','cart_merge_guest_into_account')
     AND prosecdef;
  ASSERT v_count = 6, format('las 6 RPCs de carrito deben ser SECURITY DEFINER; hay %s', v_count);

  -- EXECUTE: service_role sí, anon/authenticated no.
  ASSERT has_function_privilege('service_role', to_regproc('public.cart_add_item'), 'EXECUTE'),
    'service_role debe poder ejecutar cart_add_item';
  ASSERT NOT has_function_privilege('anon', to_regproc('public.cart_add_item'), 'EXECUTE'),
    'anon NO debe poder ejecutar cart_add_item';
  ASSERT NOT has_function_privilege('authenticated', to_regproc('public.cart_add_item'), 'EXECUTE'),
    'authenticated NO debe poder ejecutar cart_add_item';
  ASSERT NOT has_function_privilege('anon', to_regproc('public.cart_merge_guest_into_account'), 'EXECUTE'),
    'anon NO debe poder ejecutar cart_merge_guest_into_account';
  -- El helper interno no se otorga a nadie.
  ASSERT NOT has_function_privilege('service_role', to_regproc('public.cart_resolve_active_id'), 'EXECUTE'),
    'cart_resolve_active_id es interno: sin EXECUTE ni para service_role';
  RAISE NOTICE 'OK integridad: rename de columna/índice + SECURITY DEFINER + grants correctos.';

  RAISE NOTICE '=== SECCIÓN 1: TODO OK ===';
END $$;


-- ============================================================
-- SECCIÓN 2 — RLS (cambiando de rol)
-- ============================================================
DO $$
DECLARE v_admin UUID; v_cart UUID;
BEGIN
  SELECT id INTO v_admin FROM public.profiles WHERE role = 'admin' LIMIT 1;
  IF v_admin IS NULL THEN
    RAISE EXCEPTION 'La Sección 2 necesita al menos un profile con role = admin.';
  END IF;
  v_cart := public.cart_add_item(v_admin, NULL, 'tshirt',
    (SELECT tshirt_id FROM public.tshirt_variants LIMIT 1),
    (SELECT id FROM public.tshirt_variants LIMIT 1), 'M', 1, 10);
END $$;

-- 2a. authenticated no-admin. UUID fijo e inexistente en profiles (el mismo
-- valor en las dos GUCs, para que auth.uid() sea determinista sin importar
-- cuál lea la versión de Supabase).
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-0000000000a1', true);
SELECT set_config('request.jwt.claims',
  json_build_object('sub', '00000000-0000-0000-0000-0000000000a1', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.carts)      = 0, 'RLS: authenticated no-admin NO ve carritos';
  ASSERT (SELECT count(*) FROM public.cart_items) = 0, 'RLS: authenticated no-admin NO ve líneas';
  BEGIN
    INSERT INTO public.carts (guest_token_hash) VALUES ('rls-should-fail');
    RAISE EXCEPTION 'NO_FAIL: authenticated no debe poder INSERT directo en carts';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'OK RLS 1: authenticated no-admin sin lectura ni escritura directa.';
  END;
  BEGIN
    PERFORM public.cart_add_item(gen_random_uuid(), NULL, 'tshirt', gen_random_uuid(), gen_random_uuid(), 'M', 1, 10);
    RAISE EXCEPTION 'NO_FAIL: authenticated no debe poder EXECUTE cart_add_item';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'OK RLS 2: authenticated no puede ejecutar las RPC de carrito.';
  END;
END $$;

RESET ROLE;

-- 2b. anon
SELECT set_config('request.jwt.claims', json_build_object('role', 'anon')::text, true);
SET LOCAL ROLE anon;

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.carts)      = 0, 'RLS: anon NO ve carritos';
  ASSERT (SELECT count(*) FROM public.cart_items) = 0, 'RLS: anon NO ve líneas';
  RAISE NOTICE 'OK RLS 3: anon no ve nada.';
END $$;

RESET ROLE;

-- 2c. admin
SELECT set_config('request.jwt.claim.sub',
  (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1)::text, true);
SELECT set_config('request.jwt.claims',
  json_build_object('sub', (SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1)::text,
                    'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
BEGIN
  ASSERT (SELECT count(*) FROM public.carts)      >= 1, 'RLS: un admin debe ver los carritos';
  ASSERT (SELECT count(*) FROM public.cart_items) >= 1, 'RLS: un admin debe ver las líneas';
  BEGIN
    INSERT INTO public.carts (guest_token_hash) VALUES ('rls-admin-should-fail');
    RAISE EXCEPTION 'NO_FAIL: ni un admin debe poder INSERT directo en carts';
  EXCEPTION WHEN insufficient_privilege THEN
    RAISE NOTICE 'OK RLS 4: admin ve pero no escribe directo.';
  END;
END $$;

RESET ROLE;

DO $$ BEGIN RAISE NOTICE '=== SECCIÓN 2 (RLS): TODO OK ==='; END $$;
DO $$ BEGIN RAISE NOTICE '=== FASE 1: TODAS LAS VERIFICACIONES PASARON (rollback) ==='; END $$;

ROLLBACK;

-- ============================================================
-- SECCIÓN 3 — Concurrencia real (manual, dos pestañas del SQL Editor)
-- ============================================================
-- No se puede probar dentro de un script secuencial: hace falta que dos
-- transacciones corran a la vez. Cada bloque se COMMITEA a propósito para
-- dejar el estado; al final hay un script de limpieza.
--
-- ── 3.1 · cart_add_item concurrente de la MISMA identidad ──────────────
-- Debe cumplirse: dos adds de la misma línea NO pierden cantidad y NO
-- duplican la línea (el FOR UPDATE de cart_resolve_active_id serializa).
--
--  Pestaña A y Pestaña B, con <PROFILE> = un id real de public.profiles y
--  <TID>/<VID> = tshirt_id/id de una fila real de tshirt_variants:
--
--    -- (correr una vez, en cualquier pestaña, para partir de cero)
--    DELETE FROM public.cart_items ci USING public.carts c
--     WHERE ci.cart_id = c.id AND c.profile_id = '<PROFILE>';
--    DELETE FROM public.carts WHERE profile_id = '<PROFILE>';
--
--  Pega en AMBAS pestañas (sin ejecutar todavía):
--
--    BEGIN;
--    SELECT public.cart_add_item('<PROFILE>', NULL, 'tshirt', '<TID>', '<VID>', 'M', 1, 100);
--    SELECT pg_sleep(3);     -- mantiene la transacción abierta ~3s
--    COMMIT;
--
--  Ejecuta A y, dentro de esos 3s, ejecuta B. B se bloquea hasta que A
--  comitea; luego suma sobre la misma línea. Verifica:
--
--    SELECT count(*) AS lineas, sum(quantity) AS total
--    FROM public.cart_items ci JOIN public.carts c ON c.id = ci.cart_id
--    WHERE c.profile_id = '<PROFILE>' AND c.status = 'active';
--
--  Esperado: lineas = 1, total = 2. Nunca lineas = 2, nunca total = 1.
--
-- ── 3.2 · cart_add_item — primera creación concurrente ────────────────
--  Igual que 3.1 pero partiendo SIN carrito (corre el DELETE de arriba
--  primero). Una transacción crea el carrito; la otra choca con
--  carts_one_active_per_profile, lo captura y reusa el mismo carrito.
--  Esperado idéntico: 1 carrito, 1 línea, total = 2.
--
-- ── 3.3 · cart_merge_guest_into_account concurrente ───────────────────
--  Dos logins casi simultáneos de la misma persona no deben duplicar
--  cantidades ni fusionar dos veces.
--
--    -- setup (una vez): carrito de invitado con una línea
--    SELECT public.cart_add_item(NULL, 'concurr-guest-hash', 'tshirt', '<TID>', '<VID>', 'M', 2, 100);
--
--  Pega en AMBAS pestañas (sin ejecutar):
--
--    BEGIN;
--    SELECT * FROM public.cart_merge_guest_into_account('<PROFILE>', 'concurr-guest-hash');
--    SELECT pg_sleep(3);
--    COMMIT;
--
--  Ejecuta las dos casi a la vez. Una devuelve 'reassigned' (o 'merged');
--  la otra se bloquea y luego devuelve 'noop'. Verifica:
--
--    SELECT c.status, ci.size, ci.quantity
--    FROM public.carts c LEFT JOIN public.cart_items ci ON ci.cart_id = c.id
--    WHERE c.profile_id = '<PROFILE>' OR c.guest_token_hash = 'concurr-guest-hash'
--    ORDER BY c.status;
--
--  Esperado: exactamente 1 carrito active del profile con la línea M en
--  quantity = 2 (NUNCA 4), y el carrito de invitado en status = 'merged'.
--
-- ── Limpieza ─────────────────────────────────────────────────────────
--    DELETE FROM public.cart_items ci USING public.carts c
--     WHERE ci.cart_id = c.id
--       AND (c.profile_id = '<PROFILE>' OR c.guest_token_hash IN ('concurr-guest-hash'));
--    DELETE FROM public.carts
--     WHERE profile_id = '<PROFILE>' OR guest_token_hash IN ('concurr-guest-hash');
-- ============================================================
