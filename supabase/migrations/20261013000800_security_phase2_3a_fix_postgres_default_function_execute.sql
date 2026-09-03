-- ============================================================
-- SEGURIDAD — FASE 2.3A (corrección definitiva tras diagnóstico 42501
-- + corrección del alcance tras la investigación del origen de `anon`)
-- Cierra el default de EXECUTE para `anon` Y `authenticated` sobre
-- funciones NUEVAS propiedad de `postgres` en el schema public.
-- ============================================================
-- ANTECEDENTE 1 (42501):
--   20261013000700_security_phase2_3a_revoke_default_function_execute.sql
--   intentó revocar el default de EXECUTE para anon/authenticated
--   iterando TODOS los owners distintos de funciones en `public`,
--   incluyendo `supabase_admin`. Falló con:
--     ERROR 42501: permission denied to change default privileges
--     FOR ROLE supabase_admin
--   porque ALTER DEFAULT PRIVILEGES FOR ROLE X exige que current_user
--   sea X, sea miembro de X, o sea superusuario — y `postgres` (el rol
--   que ejecuta el SQL Editor / las migraciones de este proyecto) NO es
--   miembro de `supabase_admin` (límite de plataforma intencional de
--   Supabase: `supabase_admin` es el rol de control-plane interno).
--   Al fallar dentro de una única transacción, la migración completa se
--   revirtió — NO quedó aplicada. Esa migración NO se modifica (sigue
--   documentando el intento fallido) ni se vuelve a ejecutar.
--
-- ANTECEDENTE 2 (alcance incompleto): la primera versión de ESTA
-- migración revocaba EXECUTE solo de `authenticated`, basada en un
-- resumen de security_phase2_3a_privilege_blocker.sql que no reportó
-- ninguna fila `postgres -> anon -> EXECUTE`. Al aplicarla, el probe
-- interno falló exactamente en el chequeo de `anon`
-- (has_function_privilege('anon', ...) = true sobre la función nueva),
-- y la migración se revirtió por completo (nunca quedó aplicada
-- tampoco). La investigación de seguimiento
-- (supabase/manual_verification/security_phase2_3a_anon_origin_probe.sql,
-- bloque C: pg_default_acl para FUNCTIONS de public, SIN filtrar por
-- owner y decodificado con aclexplode) confirmó con datos reales que la
-- fila (postgres, public, 'f') SÍ concede EXECUTE simultáneamente a
-- anon, authenticated, postgres Y service_role — las cuatro. El resumen
-- previo simplemente no reportó la fila de `anon` (que ya estaba en el
-- resultado crudo de esa misma consulta); esta migración se corrige con
-- el dato completo.
--
-- DIAGNÓSTICO REAL CONFIRMADO (owners de las funciones de negocio):
--   * Las 75 funciones propias de Madcarmo en `public`
--     (prepare_wompi_payment, finalize_wompi_payment_attempt,
--     admin_set_user_role, admin_list_customers, rate_limit_hit,
--     release_expired_stock_reservations, cart_*, create_pqrsf,
--     get_order_tracking, validate_discount_code, etc.) tienen
--     owner = postgres.
--   * pg_default_acl (decodificado con aclexplode) para FUNCTIONS en
--     public muestra, para defaclrole = postgres:
--       anon          -> EXECUTE   <-- el problema real a cerrar
--       authenticated -> EXECUTE   <-- el problema real a cerrar
--       postgres      -> EXECUTE
--       service_role  -> EXECUTE
--   * `supabase_admin -> anon/authenticated -> EXECUTE` SÍ existe, pero
--     es irrelevante para las funciones de negocio del proyecto: ese
--     default solo aplicaría a funciones que `supabase_admin` cree en
--     `public` (típicamente instaladas por extensiones — unaccent,
--     pg_trgm, btree_gist — no RPC de negocio). Las migraciones de este
--     proyecto SIEMPRE crean funciones como `postgres`. NO SE TOCA.
--   * current_user puede actuar como `postgres` (mismo rol); NO puede
--     actuar como `supabase_admin`.
--
-- ALCANCE — SOLO el default de EXECUTE sobre FUNCTIONS, FOR ROLE
-- postgres, en el schema public, para anon Y authenticated. No toca
-- supabase_admin, no itera owners, no toca TABLES/SEQUENCES/TYPES, no
-- toca otros schemas, no toca ninguna función existente (eso ya se hizo
-- función por función en 20260929000000 / 20261013000500 /
-- 20261013000600), no modifica ninguna migración histórica.
--
-- service_role y postgres se conservan sin cambios en el default (misma
-- justificación que en 20261013000700: service_role no es un cliente
-- expuesto por PostgREST con API key pública — es el rol de
-- createAdminClient()/webhook/cron; postgres es el propio owner y
-- siempre puede ejecutar sus funciones).
--
-- Idempotente: revocar un default privilege ya revocado no falla (no-op
-- de PostgreSQL). Se autoverifica creando una función de prueba
-- temporal — propiedad confirmada de `postgres` — dentro de la misma
-- transacción, comprobando con has_function_privilege() que
-- anon/authenticated quedan sin EXECUTE y que postgres/service_role lo
-- conservan, y eliminándola. Si algo no coincide, aborta con RAISE
-- EXCEPTION (no puede "pasar en falso").
-- ============================================================

BEGIN;

-- 1. El cambio de default privilege en sí: SOLO FOR ROLE postgres, SOLO
--    anon y authenticated (confirmado por pg_default_acl real, bloque C
--    de security_phase2_3a_anon_origin_probe.sql). supabase_admin no se
--    toca. postgres y service_role no están en la lista FROM, conservan
--    su EXECUTE.
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
IN SCHEMA public
REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- 2. PRUEBA REAL: crear una función de prueba temporal en public,
--    confirmar que su owner es efectivamente `postgres` (para que la
--    prueba sea representativa del owner auditado), verificar sus
--    privilegios con has_function_privilege(), y eliminarla en la misma
--    transacción.
DO $$
DECLARE
  v_oid   OID;
  v_owner TEXT;
BEGIN
  CREATE FUNCTION public.__phase2_3a_postgres_default_probe()
  RETURNS void
  LANGUAGE sql
  AS $body$ SELECT 1 $body$;

  SELECT p.oid, r.rolname INTO v_oid, v_owner
  FROM pg_proc p
  JOIN pg_namespace n ON n.oid = p.pronamespace
  JOIN pg_roles r      ON r.oid = p.proowner
  WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_postgres_default_probe';

  IF v_owner IS DISTINCT FROM 'postgres' THEN
    DROP FUNCTION public.__phase2_3a_postgres_default_probe();
    RAISE EXCEPTION 'FASE 2.3A (fix) FALLA: la función de prueba quedó con owner % en vez de postgres — la sesión que aplica esta migración no corre como postgres, así que el resultado del probe no sería representativo del owner auditado. Investigar antes de reintentar.', v_owner;
  END IF;

  IF has_function_privilege('anon', v_oid, 'EXECUTE') THEN
    DROP FUNCTION public.__phase2_3a_postgres_default_probe();
    RAISE EXCEPTION 'FASE 2.3A (fix) FALLA: anon recibió EXECUTE automático sobre una función nueva propiedad de postgres';
  END IF;

  IF has_function_privilege('authenticated', v_oid, 'EXECUTE') THEN
    DROP FUNCTION public.__phase2_3a_postgres_default_probe();
    RAISE EXCEPTION 'FASE 2.3A (fix) FALLA: authenticated todavía recibe EXECUTE automático — el REVOKE del default FOR ROLE postgres no surtió efecto';
  END IF;

  IF NOT has_function_privilege('postgres', v_oid, 'EXECUTE') THEN
    DROP FUNCTION public.__phase2_3a_postgres_default_probe();
    RAISE EXCEPTION 'FASE 2.3A (fix) FALLA: postgres perdió EXECUTE sobre sus propias funciones nuevas (no se tocó ese grant; no debería ocurrir)';
  END IF;

  IF NOT has_function_privilege('service_role', v_oid, 'EXECUTE') THEN
    DROP FUNCTION public.__phase2_3a_postgres_default_probe();
    RAISE EXCEPTION 'FASE 2.3A (fix) FALLA: service_role perdió EXECUTE sobre funciones nuevas propiedad de postgres (no se tocó ese grant; no debería ocurrir)';
  END IF;

  DROP FUNCTION public.__phase2_3a_postgres_default_probe();

  RAISE NOTICE 'FASE 2.3A (fix) OK: funciones nuevas propiedad de postgres en public -> anon=false, authenticated=false, postgres=true, service_role=true.';
END $$;

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   Ver supabase/manual_verification/security_phase2_3a_default_privileges.sql
--   (actualizado tras el diagnóstico 42501) para la verificación
--   completa: pg_default_acl decodificado con aclexplode(), RPC
--   públicas, RPC críticas, carrito, is_admin y allowlist.
-- ============================================================
