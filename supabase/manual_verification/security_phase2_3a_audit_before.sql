-- ============================================================
-- FASE 2.3A — PASO 1: AUDITORÍA (ejecutar ANTES de aplicar la migración)
-- ============================================================
-- Ejecutar en el SQL Editor de Supabase (proyecto real) y pegar el
-- resultado completo de cada bloque. No modifica nada: solo SELECT.
-- Objetivo: confirmar (a) qué ALTER DEFAULT PRIVILEGES está activo sobre
-- FUNCTIONS de public, (b) para qué rol "owner" (defaclrole) aplica, y
-- (c) qué rol es realmente el dueño (proowner) de las funciones creadas
-- por las migraciones de este proyecto, para saber si `FOR ROLE <owner>`
-- es necesario en el REVOKE.
-- ============================================================

-- A. Default privileges actualmente activos para el schema public,
--    desglosados por owner (defaclrole), tipo de objeto y grantee.
--    defaclobjtype: 'r'=tables 'S'=sequences 'f'=functions 'T'=types
SELECT
  r.rolname                          AS default_acl_owner_role,
  n.nspname                          AS schema,
  CASE d.defaclobjtype
    WHEN 'r' THEN 'tables'
    WHEN 'S' THEN 'sequences'
    WHEN 'f' THEN 'functions'
    WHEN 'T' THEN 'types'
    WHEN 'n' THEN 'schemas'
    ELSE d.defaclobjtype::text
  END                                 AS object_type,
  d.defaclacl                         AS raw_acl
FROM pg_default_acl d
JOIN pg_namespace n ON n.oid = d.defaclnamespace
JOIN pg_roles r      ON r.oid = d.defaclrole
WHERE n.nspname = 'public'
ORDER BY object_type, default_acl_owner_role;

-- B. ¿Qué rol es el owner real de las funciones creadas por las
--    migraciones? (Debe coincidir con default_acl_owner_role de A para
--    que un REVOKE FOR ROLE <owner> sea efectivo sobre funciones nuevas
--    creadas por el mismo proceso de migración.)
SELECT DISTINCT p.proowner::regrole AS function_owner_role, count(*) AS n_functions
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
GROUP BY p.proowner
ORDER BY n_functions DESC;

-- C. Rol actual de sesión / rol que normalmente aplica las migraciones
--    (usar esto como referencia; confirmar que coincide con B).
SELECT current_user, session_user;

-- D. Muestra puntual: privilegios EXECUTE reales sobre una función ya
--    endurecida (rate_limit_hit) y una pública a propósito
--    (get_order_tracking), para contrastar con el resultado esperado
--    documentado en las migraciones 20261013000500 / 20261013000600.
SELECT
  p.proname,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('public',        p.oid, 'EXECUTE') AS public_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN ('rate_limit_hit', 'get_order_tracking', 'is_admin')
ORDER BY p.proname;
