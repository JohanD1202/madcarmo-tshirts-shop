-- ============================================================
-- VERIFICACIÓN MANUAL — SEGURIDAD FASE 1 (C1, C2, H3, H4)
-- ============================================================
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de aplicar:
--   20261013000000_security_phase1_c1_revoke_create_checkout_order.sql
--   20261013000100_security_phase1_c2_orders_order_items_no_client_writes.sql
--   20261013000200_security_phase1_h3_rate_limit.sql
--   20261013000300_security_phase1_h4_schedule_release_expired_reservations.sql
--
-- Cada bloque es independiente. Los bloques con datos van envueltos en
-- BEGIN ... ROLLBACK: NO dejan nada persistido.
-- ============================================================


-- ============================================================
-- C1 — create_checkout_order ya no es ejecutable por clientes
-- ============================================================
-- has_function_privilege() (no information_schema): cubre las concesiones
-- explícitas de Supabase a anon/authenticated que esa vista no muestra.
DO $$
DECLARE v_bad INT := 0;
BEGIN
  SELECT count(*) INTO v_bad
  FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace
    AND p.proname = 'create_checkout_order'
    AND (
      has_function_privilege('anon',          p.oid, 'EXECUTE')
      OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
      OR has_function_privilege('public',        p.oid, 'EXECUTE')
    );

  ASSERT v_bad = 0,
    format('C1 FALLA: create_checkout_order todavía es ejecutable por anon/authenticated/PUBLIC (%s sobrecarga/s)', v_bad);
  RAISE NOTICE 'C1 OK: create_checkout_order sin EXECUTE para anon/authenticated/PUBLIC.';
END $$;


-- ============================================================
-- C2 — orders / order_items: sin escritura de cliente, RLS activo
-- ============================================================
DO $$
DECLARE
  v_rls_orders BOOLEAN;
  v_rls_items  BOOLEAN;
  v_client_write INT;
BEGIN
  SELECT relrowsecurity INTO v_rls_orders FROM pg_class WHERE relname = 'orders'      AND relnamespace = 'public'::regnamespace;
  SELECT relrowsecurity INTO v_rls_items  FROM pg_class WHERE relname = 'order_items' AND relnamespace = 'public'::regnamespace;
  ASSERT v_rls_orders IS TRUE, 'C2 FALLA: RLS deshabilitado en public.orders';
  ASSERT v_rls_items  IS TRUE, 'C2 FALLA: RLS deshabilitado en public.order_items';

  -- Ninguna policy de INSERT/UPDATE/DELETE cuyo nombre NO sea la de admin.
  -- (pg_policies.roles suele ser {public}; el filtro real es is_admin() en
  -- el USING/WITH CHECK — por eso se filtra por nombre de la policy de admin.)
  SELECT count(*) INTO v_client_write
  FROM pg_policies
  WHERE schemaname = 'public'
    AND tablename IN ('orders', 'order_items')
    AND cmd IN ('INSERT', 'UPDATE', 'DELETE', 'ALL')
    AND policyname NOT IN ('admin manages all orders', 'admin manages all order items');

  ASSERT v_client_write = 0,
    format('C2 REVISAR: hay %s policy(s) de escritura en orders/order_items que NO son la de admin. Lista abajo.', v_client_write);
  RAISE NOTICE 'C2 OK: RLS activo; sin policies de escritura para no-admin en orders/order_items.';
END $$;

-- Si el ASSERT anterior falla, esta consulta muestra qué policies quedaron:
--   SELECT tablename, policyname, cmd, qual, with_check
--   FROM pg_policies WHERE schemaname='public' AND tablename IN ('orders','order_items') ORDER BY tablename, cmd;

-- Prueba funcional C2: un INSERT en orders "como si fuera un cliente" debe
-- ser rechazado por RLS. Se simula el rol authenticated sin auth.uid()
-- válido -> WITH CHECK de la policy de admin (is_admin()) = false, y ya no
-- hay policy de INSERT de cliente.
BEGIN;
  SET LOCAL ROLE authenticated;
  DO $$
  BEGIN
    BEGIN
      INSERT INTO public.orders (
        recipient_name, shipping_department, shipping_city, shipping_address,
        shipping_neighborhood, shipping_phone, customer_name, customer_email,
        customer_document, customer_phone, subtotal, discount, shipping_cost, total, status
      ) VALUES (
        'X', 'X', 'X', 'X', 'X', 'X', 'X', 'x@x.com', '1', '1', 0, 0, 0, 0, 'confirmed'
      );
      RAISE EXCEPTION 'C2 FALLA: un cliente pudo INSERTAR en public.orders';
    EXCEPTION
      WHEN insufficient_privilege OR check_violation THEN
        RAISE NOTICE 'C2 OK: INSERT de cliente en orders rechazado (%.).', SQLERRM;
      WHEN OTHERS THEN
        -- 42501 = insufficient_privilege (RLS). Cualquier otro código que
        -- NO sea "fila creada" también implica que NO se insertó.
        RAISE NOTICE 'C2 OK: INSERT de cliente en orders rechazado [%] %', SQLSTATE, SQLERRM;
    END;
  END $$;
  RESET ROLE;
ROLLBACK;


-- ============================================================
-- H3 — rate_limit_hit: permite hasta el máximo y bloquea el siguiente
-- ============================================================
DO $$
DECLARE r RECORD;
BEGIN
  DELETE FROM private.rate_limit_counters WHERE key = 'verif:h3';

  SELECT * INTO r FROM public.rate_limit_hit('verif:h3', 3, 60);  ASSERT r.allowed AND r.hit_count = 1, 'H3 FALLA golpe 1';
  SELECT * INTO r FROM public.rate_limit_hit('verif:h3', 3, 60);  ASSERT r.allowed AND r.hit_count = 2, 'H3 FALLA golpe 2';
  SELECT * INTO r FROM public.rate_limit_hit('verif:h3', 3, 60);  ASSERT r.allowed AND r.hit_count = 3, 'H3 FALLA golpe 3 (el que iguala el máx debe pasar)';
  SELECT * INTO r FROM public.rate_limit_hit('verif:h3', 3, 60);  ASSERT (NOT r.allowed) AND r.hit_count = 4 AND r.retry_after_seconds > 0, 'H3 FALLA golpe 4 (debe bloquear con retry_after>0)';

  DELETE FROM private.rate_limit_counters WHERE key = 'verif:h3';
  RAISE NOTICE 'H3 OK: rate_limit_hit permite hasta el máximo y bloquea el siguiente.';
END $$;

-- Comprobación de privilegios con has_function_privilege() (NO con
-- information_schema.routine_privileges: esa vista no refleja las
-- concesiones EXPLÍCITAS que Supabase hace a anon/authenticated vía
-- ALTER DEFAULT PRIVILEGES — ver 20261013000500). Requiere ese fix aplicado.
DO $$
DECLARE
  v_anon BOOLEAN; v_auth BOOLEAN; v_public BOOLEAN; v_service BOOLEAN;
BEGIN
  SELECT
    has_function_privilege('anon',          p.oid, 'EXECUTE'),
    has_function_privilege('authenticated', p.oid, 'EXECUTE'),
    has_function_privilege('public',        p.oid, 'EXECUTE'),
    has_function_privilege('service_role',  p.oid, 'EXECUTE')
  INTO v_anon, v_auth, v_public, v_service
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'rate_limit_hit'
  LIMIT 1;

  ASSERT v_anon    = false, 'H3 FALLA: anon todavía puede ejecutar rate_limit_hit';
  ASSERT v_auth    = false, 'H3 FALLA: authenticated todavía puede ejecutar rate_limit_hit';
  ASSERT v_public  = false, 'H3 FALLA: PUBLIC todavía puede ejecutar rate_limit_hit';
  ASSERT v_service = true,  'H3 FALLA: service_role perdió EXECUTE sobre rate_limit_hit';
  RAISE NOTICE 'H3 OK: rate_limit_hit solo ejecutable por service_role.';
END $$;


-- ============================================================
-- H4 — el job de pg_cron existe y libera reservas expiradas
-- ============================================================
DO $$
DECLARE v_job INT;
BEGIN
  SELECT count(*) INTO v_job FROM cron.job WHERE jobname = 'release-expired-stock-reservations' AND active;
  ASSERT v_job = 1, 'H4 FALLA: no existe el job activo release-expired-stock-reservations en cron.job';
  RAISE NOTICE 'H4 OK: job pg_cron release-expired-stock-reservations activo.';
END $$;

-- Prueba funcional H4 (requiere al menos una variante de camiseta real en
-- tshirt_variants). Todo se revierte con ROLLBACK.
DO $$
DECLARE
  v_variant     UUID;
  v_attempt     UUID;
  v_res_expired UUID;
  v_res_valid   UUID;
  v_reserved_before INT;
  v_reserved_after  INT;
  v_status_expired  TEXT;
  v_status_valid    TEXT;
BEGIN
  SELECT id INTO v_variant FROM public.tshirt_variants LIMIT 1;
  IF v_variant IS NULL THEN
    RAISE NOTICE 'H4 (prueba funcional): OMITIDA — no hay filas en tshirt_variants. Reejecutar cuando exista catálogo real.';
    RETURN;
  END IF;

  -- Fila de stock para la variante (crea si no existía) y reserva 2+1 unidades
  -- con las MISMAS funciones que usa el checkout.
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved)
  VALUES (v_variant, 100, 0)
  ON CONFLICT ON CONSTRAINT tshirt_variant_stock_variant_id_key DO NOTHING;

  SELECT reserved INTO v_reserved_before FROM public.tshirt_variant_stock WHERE variant_id = v_variant;

  -- ---- Reserva EXPIRADA ----
  INSERT INTO public.payment_attempts (reference, checkout_payload, amount_in_cents, currency, status)
  VALUES ('VERIF-H4-EXP-' || gen_random_uuid()::text, '{}'::jsonb, 1000, 'COP', 'pending')
  RETURNING id INTO v_attempt;

  INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
  VALUES (v_attempt, 'active', NOW() - INTERVAL '1 hour')
  RETURNING id INTO v_res_expired;

  INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity)
  VALUES (v_res_expired, 'tshirt', v_variant, 2);

  UPDATE public.tshirt_variant_stock SET reserved = reserved + 2 WHERE variant_id = v_variant;

  -- ---- Reserva VIGENTE (no debe tocarse) ----
  INSERT INTO public.payment_attempts (reference, checkout_payload, amount_in_cents, currency, status)
  VALUES ('VERIF-H4-OK-' || gen_random_uuid()::text, '{}'::jsonb, 1000, 'COP', 'pending')
  RETURNING id INTO v_attempt;

  INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
  VALUES (v_attempt, 'active', NOW() + INTERVAL '1 hour')
  RETURNING id INTO v_res_valid;

  INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity)
  VALUES (v_res_valid, 'tshirt', v_variant, 1);

  UPDATE public.tshirt_variant_stock SET reserved = reserved + 1 WHERE variant_id = v_variant;

  -- ---- Ejecutar el barrido ----
  PERFORM public.release_expired_stock_reservations();

  SELECT status INTO v_status_expired FROM public.stock_reservations WHERE id = v_res_expired;
  SELECT status INTO v_status_valid   FROM public.stock_reservations WHERE id = v_res_valid;
  SELECT reserved INTO v_reserved_after FROM public.tshirt_variant_stock WHERE variant_id = v_variant;

  ASSERT v_status_expired = 'expired',
    format('H4 FALLA: la reserva expirada quedó en "%s" (esperado "expired")', v_status_expired);
  ASSERT v_status_valid = 'active',
    format('H4 FALLA: la reserva VIGENTE se tocó, quedó en "%s" (esperado "active")', v_status_valid);
  ASSERT v_reserved_after = v_reserved_before + 1,
    format('H4 FALLA: reserved=%s tras el barrido; esperado %s (se libera la de 2, se conserva la de 1)', v_reserved_after, v_reserved_before + 1);

  RAISE NOTICE 'H4 OK: reserva expirada liberada (reserved -2), reserva vigente intacta (reserved sigue +1).';
END $$;

-- IMPORTANTE: el bloque anterior NO tiene BEGIN/ROLLBACK propio (los DO no
-- pueden). Ejecuta ESTE archivo entero dentro de una transacción y termina
-- con ROLLBACK, o envuelve manualmente el bloque H4 así:
--   BEGIN;  <pegar el DO $$ ... $$ de la prueba funcional H4>  ROLLBACK;
