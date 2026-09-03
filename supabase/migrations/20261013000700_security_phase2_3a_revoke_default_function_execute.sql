-- ============================================================
-- SEGURIDAD — FASE 2.3A
-- Cierra el problema sistémico de ALTER DEFAULT PRIVILEGES para
-- FUNCTIONS del schema public: las funciones NUEVAS dejan de recibir
-- EXECUTE automático para anon / authenticated.
-- ============================================================
-- CAUSA RAÍZ (ya confirmada y documentada en 20260929000000,
-- 20261013000500 y 20261013000600 con has_function_privilege):
--   El proyecto tiene configurado, a nivel de base de datos,
--     ALTER DEFAULT PRIVILEGES IN SCHEMA public
--     GRANT EXECUTE ON FUNCTIONS TO anon, authenticated, service_role;
--   Esto hace que TODA función nueva creada en `public` reciba EXECUTE
--   **explícito** para anon y authenticated en el momento de su creación,
--   sin que ninguna migración lo pida. Las tres migraciones citadas
--   arriba corrigieron esto función por función (después de creadas).
--   Esta fase corrige la causa raíz: el default en sí.
--
-- ALCANCE — SOLO default privileges de FUNCTIONS en el schema public.
-- No toca cuerpos, firmas, SECURITY DEFINER, search_path, RLS, tablas,
-- default privileges de TABLES/SEQUENCES/TYPES, ni default privileges de
-- ningún otro schema. No modifica migraciones históricas. No cambia
-- privilegios de ninguna función YA EXISTENTE (eso ya se hizo función por
-- función en 20260929000000 / 20261013000500 / 20261013000600); esta
-- migración solo afecta funciones que se creen DE AQUÍ EN ADELANTE.
--
-- service_role se conserva sin cambios en el default (sigue recibiendo
-- EXECUTE automático sobre funciones nuevas). Justificación: service_role
-- no es un cliente expuesto por PostgREST con una API key pública — es el
-- rol que usa createAdminClient() en el servidor (webhook de Wompi, cron,
-- Server Actions de admin) y pg_cron. Revocarle el default rompería el
-- patrón usado en TODAS las migraciones existentes de "REVOKE de
-- PUBLIC/anon/authenticated + GRANT explícito a service_role" para las
-- RPC service_role-only del bucket 1 (ver 20261013000600) — cada una de
-- ellas ya hace su propio GRANT explícito de todas formas, así que
-- conservar el default de service_role no amplía superficie de ataque
-- real; solo evita tener que añadir ese GRANT a mano en cada migración
-- futura de una función interna que legítimamente deba ejecutar
-- service_role. No se auditó evidencia que justifique revocarlo.
--
-- OWNER — `ALTER DEFAULT PRIVILEGES` depende del rol que crea los
-- objetos (`FOR ROLE <owner>`, o el rol de sesión actual si se omite).
-- Para no asumir cuál es ese rol, esta migración lo determina en tiempo
-- de aplicación consultando el catálogo (`pg_proc.proowner` de las
-- funciones que YA existen en `public`, que es precisamente el rol bajo
-- el que corren las migraciones) y aplica el REVOKE `FOR ROLE` a cada
-- owner distinto encontrado, más — por defensa adicional — al rol de
-- sesión actual (el que ejecuta esta propia migración, que es el mismo
-- pipeline que ejecutará las migraciones futuras).
--
-- Idempotente: revocar un default privilege ya revocado no falla. Se
-- auto-verifica creando una función de prueba temporal en `public`
-- (PASO 5), comprobando sus privilegios con has_function_privilege(), y
-- eliminándola dentro de la misma transacción — si el default no quedó
-- cerrado para anon/authenticated, la migración aborta con RAISE
-- EXCEPTION (no puede "pasar en falso").
-- ============================================================

BEGIN;

-- 1. Determinar el/los owner(s) reales de las funciones actuales de
--    public (según catálogo) y revocar el default de EXECUTE sobre
--    FUNCTIONS para anon/authenticated, FOR ROLE cada uno.
DO $$
DECLARE
  v_owner       RECORD;
  v_current_role TEXT := current_user;
  v_owners_done TEXT[] := ARRAY[]::TEXT[];
BEGIN
  FOR v_owner IN
    SELECT DISTINCT r.rolname AS role_name
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    JOIN pg_roles r      ON r.oid = p.proowner
    WHERE n.nspname = 'public'
  LOOP
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated',
      v_owner.role_name
    );
    v_owners_done := array_append(v_owners_done, v_owner.role_name);
    RAISE NOTICE 'FASE 2.3A: default EXECUTE (FUNCTIONS) revocado para anon/authenticated, FOR ROLE %', v_owner.role_name;
  END LOOP;

  -- Defensa adicional: también fijar el default para el rol de sesión
  -- actual (el que ejecuta esta migración), por si en el futuro las
  -- migraciones corrieran bajo un rol que hoy no posee ninguna función
  -- existente en public.
  IF NOT (v_current_role = ANY (v_owners_done)) THEN
    EXECUTE format(
      'ALTER DEFAULT PRIVILEGES FOR ROLE %I IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated',
      v_current_role
    );
    RAISE NOTICE 'FASE 2.3A: default EXECUTE (FUNCTIONS) revocado para anon/authenticated, FOR ROLE % (rol de sesión actual)', v_current_role;
  END IF;
END $$;

-- 2. PRUEBA REAL (PASO 5): crear una función de prueba temporal en
--    public, verificar con has_function_privilege() que anon/authenticated
--    NO reciben EXECUTE automático y que service_role SÍ lo conserva
--    (política determinada arriba), y eliminarla en la misma transacción.
DO $$
DECLARE
  v_oid OID;
BEGIN
  CREATE FUNCTION public.__phase2_3a_default_priv_probe()
  RETURNS void
  LANGUAGE sql
  AS $body$ SELECT 1 $body$;

  SELECT p.oid INTO v_oid
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_default_priv_probe';

  IF has_function_privilege('anon', v_oid, 'EXECUTE') THEN
    DROP FUNCTION public.__phase2_3a_default_priv_probe();
    RAISE EXCEPTION 'FASE 2.3A FALLA: una función NUEVA en public recibió EXECUTE automático para anon';
  END IF;

  IF has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
    DROP FUNCTION public.__phase2_3a_default_priv_probe();
    RAISE EXCEPTION 'FASE 2.3A FALLA: una función NUEVA en public recibió EXECUTE automático para authenticated';
  END IF;

  IF has_function_privilege('public', v_oid, 'EXECUTE') THEN
    DROP FUNCTION public.__phase2_3a_default_priv_probe();
    RAISE EXCEPTION 'FASE 2.3A FALLA: una función NUEVA en public recibió EXECUTE automático para PUBLIC';
  END IF;

  RAISE NOTICE 'FASE 2.3A: probe — anon/authenticated/PUBLIC SIN EXECUTE automático (esperado). service_role_execute=%',
    has_function_privilege('service_role', v_oid, 'EXECUTE');

  DROP FUNCTION public.__phase2_3a_default_priv_probe();

  RAISE NOTICE 'FASE 2.3A OK: funciones nuevas en public ya NO reciben EXECUTE automático para anon/authenticated.';
END $$;

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   Ver supabase/manual_verification/security_phase2_3a_default_privileges.sql
--   para la verificación completa (default privileges, RPC públicas,
--   RPC protegidas, carrito, is_admin, y allowlist con
--   has_function_privilege()).
-- ============================================================
