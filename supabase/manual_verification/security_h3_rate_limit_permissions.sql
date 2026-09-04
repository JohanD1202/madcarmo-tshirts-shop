-- ============================================================
-- VERIFICACIÓN MANUAL — H3 · permisos + funcionalidad de rate_limit_hit
-- ============================================================
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de aplicar:
--   20261013000200_security_phase1_h3_rate_limit.sql
--   20261013000500_security_phase2_1_rate_limit_hit_execute_privileges.sql
--
-- No persiste datos (limpia sus filas de prueba).
-- ============================================================


-- ------------------------------------------------------------
-- 1. PERMISOS — con has_function_privilege() (fuente autoritativa)
-- ------------------------------------------------------------
DO $$
DECLARE
  v_anon    BOOLEAN;
  v_auth    BOOLEAN;
  v_public  BOOLEAN;
  v_service BOOLEAN;
BEGIN
  SELECT
    has_function_privilege('anon',          p.oid, 'EXECUTE'),
    has_function_privilege('authenticated', p.oid, 'EXECUTE'),
    has_function_privilege('public',        p.oid, 'EXECUTE'),
    has_function_privilege('service_role',  p.oid, 'EXECUTE')
  INTO v_anon, v_auth, v_public, v_service
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public'
    AND p.proname = 'rate_limit_hit'
  LIMIT 1;

  RAISE NOTICE 'anon=% authenticated=% public=% service_role=%', v_anon, v_auth, v_public, v_service;

  ASSERT v_anon    = false, 'H3 FALLA: anon todavía puede ejecutar rate_limit_hit';
  ASSERT v_auth    = false, 'H3 FALLA: authenticated todavía puede ejecutar rate_limit_hit';
  ASSERT v_public  = false, 'H3 FALLA: PUBLIC todavía puede ejecutar rate_limit_hit';
  ASSERT v_service = true,  'H3 FALLA: service_role perdió EXECUTE sobre rate_limit_hit';

  RAISE NOTICE 'H3 OK (permisos): anon/authenticated/PUBLIC = FALSE, service_role = TRUE.';
END $$;

-- Comprobación equivalente para CUALQUIER sobrecarga (por si aparece una
-- segunda firma): ninguna debe ser ejecutable por anon/authenticated.
DO $$
DECLARE v_rec RECORD;
BEGIN
  FOR v_rec IN
    SELECT p.oid, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'rate_limit_hit'
  LOOP
    ASSERT NOT has_function_privilege('anon', v_rec.oid, 'EXECUTE'),
      format('H3 FALLA: anon ejecuta rate_limit_hit(%s)', v_rec.args);
    ASSERT NOT has_function_privilege('authenticated', v_rec.oid, 'EXECUTE'),
      format('H3 FALLA: authenticated ejecuta rate_limit_hit(%s)', v_rec.args);
    ASSERT has_function_privilege('service_role', v_rec.oid, 'EXECUTE'),
      format('H3 FALLA: service_role NO ejecuta rate_limit_hit(%s)', v_rec.args);
  END LOOP;
  RAISE NOTICE 'H3 OK (permisos, todas las sobrecargas).';
END $$;


-- ------------------------------------------------------------
-- 2. FUNCIONALIDAD — permite hasta el máximo, bloquea el siguiente,
--    y retry_after_seconds es coherente. (Se ejecuta como el rol actual
--    del SQL Editor, que sí puede llamarla; en la app la llama el
--    servidor con la service_role key.)
-- ------------------------------------------------------------
DO $$
DECLARE
  r      RECORD;
  v_key  TEXT := 'verif:h3-perms:' || gen_random_uuid()::text;
BEGIN
  SELECT * INTO r FROM public.rate_limit_hit(v_key, 3, 60);
  ASSERT r.allowed AND r.hit_count = 1 AND r.retry_after_seconds = 0, 'H3 FALLA golpe 1';

  SELECT * INTO r FROM public.rate_limit_hit(v_key, 3, 60);
  ASSERT r.allowed AND r.hit_count = 2, 'H3 FALLA golpe 2';

  SELECT * INTO r FROM public.rate_limit_hit(v_key, 3, 60);
  ASSERT r.allowed AND r.hit_count = 3, 'H3 FALLA golpe 3 (el que iguala el máximo debe pasar)';

  SELECT * INTO r FROM public.rate_limit_hit(v_key, 3, 60);
  ASSERT (NOT r.allowed) AND r.hit_count = 4 AND r.retry_after_seconds BETWEEN 1 AND 60,
    'H3 FALLA golpe 4 (debe bloquear con 1 <= retry_after_seconds <= 60)';

  -- Limpieza de las filas de prueba de esta ejecución.
  DELETE FROM private.rate_limit_counters WHERE key = v_key;

  RAISE NOTICE 'H3 OK (funcionalidad): 3 permitidos, el 4.º bloqueado, retry_after coherente.';
END $$;
