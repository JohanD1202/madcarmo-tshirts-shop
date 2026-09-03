-- ============================================================
-- SEGURIDAD — FASE 2.1 · H3 (cierre)
-- Revoca EXECUTE de public.rate_limit_hit a anon / authenticated
-- ============================================================
-- CAUSA RAÍZ (confirmada por verificación manual con has_function_privilege):
--   Supabase aplica `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE
--   ON FUNCTIONS TO anon, authenticated, service_role`, así que TODA función
--   nueva en `public` nace con EXECUTE **explícito** para esos tres roles.
--   La migración 20261013000200 (Fase 1) solo hizo
--   `REVOKE ALL ... FROM PUBLIC` — que NO quita esas concesiones explícitas
--   a `anon` / `authenticated`. Resultado real:
--       anon_execute          = true    <-- FALLO
--       authenticated_execute = true    <-- FALLO
--       public_execute        = false
--       service_role_execute  = true
--   (Mismo patrón, misma causa y misma solución que
--    20260929000000_cart_rpcs_execute_privileges.sql para las RPC de carrito.)
--
-- ESTA MIGRACIÓN — SOLO PRIVILEGIOS. No toca el cuerpo, la firma,
-- SECURITY DEFINER, el search_path, los límites, la tabla
-- private.rate_limit_counters, ni ningún caller / endpoint. Idempotente y
-- auto-verificada: si al terminar `anon` o `authenticated` siguen pudiendo
-- ejecutar la función, o `service_role` la perdió, aborta con RAISE.
--
-- Firma real (verificada): public.rate_limit_hit(text, integer, integer).
-- Se resuelve en tiempo de aplicación con
-- pg_get_function_identity_arguments(p.oid) para cubrir cualquier
-- sobrecarga presente sin escribirla a mano.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_rec RECORD;
  v_sig TEXT;
  v_n   INT := 0;
BEGIN
  FOR v_rec IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = 'rate_limit_hit'
  LOOP
    v_sig := format('public.%I(%s)', v_rec.proname, v_rec.args);

    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);

    v_n := v_n + 1;
    RAISE NOTICE 'privilegios ajustados: %', v_sig;
  END LOOP;

  IF v_n = 0 THEN
    RAISE EXCEPTION 'No existe public.rate_limit_hit — ¿se aplicó 20261013000200_security_phase1_h3_rate_limit.sql?';
  END IF;

  -- Auto-verificación (aplicar == verificar), con has_function_privilege().
  FOR v_rec IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = 'rate_limit_hit'
  LOOP
    IF has_function_privilege('anon', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'H3 FALLA: anon todavía puede ejecutar public.%()', v_rec.proname;
    END IF;
    IF has_function_privilege('authenticated', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'H3 FALLA: authenticated todavía puede ejecutar public.%()', v_rec.proname;
    END IF;
    IF has_function_privilege('public', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'H3 FALLA: PUBLIC todavía puede ejecutar public.%()', v_rec.proname;
    END IF;
    IF NOT has_function_privilege('service_role', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'H3 FALLA: service_role perdió EXECUTE sobre public.%()', v_rec.proname;
    END IF;
  END LOOP;

  RAISE NOTICE 'H3 OK: public.rate_limit_hit solo es ejecutable por service_role (anon/authenticated/PUBLIC = sin EXECUTE).';
END $$;

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   SELECT
--     has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
--     has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
--     has_function_privilege('public',        p.oid, 'EXECUTE') AS public_execute,
--     has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute
--   FROM pg_proc p
--   JOIN pg_namespace n ON n.oid = p.pronamespace
--   WHERE n.nspname = 'public' AND p.proname = 'rate_limit_hit';
--   -- Esperado: false / false / false / true
-- ============================================================
