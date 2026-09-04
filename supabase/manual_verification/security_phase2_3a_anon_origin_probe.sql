-- ============================================================
-- FASE 2.3A — INVESTIGACIÓN: ¿de dónde sale el EXECUTE de `anon` sobre
-- una función NUEVA propiedad de `postgres`?
-- ============================================================
-- Contexto: 20261013000800 revocó
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
--   REVOKE EXECUTE ON FUNCTIONS FROM authenticated;
-- y su probe interno falló en el chequeo de `anon` (que nunca se tocó,
-- porque el diagnóstico previo de pg_default_acl no mostraba
-- `postgres -> anon -> EXECUTE` para el schema public). La migración se
-- revirtió por completo (falló dentro de la misma transacción).
--
-- HIPÓTESIS PRINCIPAL A CONFIRMAR (no asumida, se prueba abajo en el
-- bloque C): los diagnósticos anteriores
-- (security_phase2_3a_privilege_blocker.sql,
-- security_phase2_3a_audit_before.sql) filtraban pg_default_acl con
-- `JOIN pg_namespace n ON n.oid = d.defaclnamespace` — un INNER JOIN.
-- Cuando un default privilege se configura SIN `IN SCHEMA` (alcance
-- global, toda la base de datos), PostgreSQL guarda
-- `defaclnamespace = 0`, que NO tiene fila correspondiente en
-- pg_namespace. Un INNER JOIN contra pg_namespace EXCLUYE esas filas en
-- silencio — sin error, sin aviso. Si el default real de `postgres`
-- para FUNCTIONS fue configurado a nivel global (sin IN SCHEMA), nunca
-- apareció en ningún diagnóstico previo, y el REVOKE ... IN SCHEMA
-- public de la migración 800 solo creó/tocó una fila específica de
-- `public` sin afectar la fila global — que seguiría concediendo
-- EXECUTE a anon/authenticated para CUALQUIER función nueva de
-- `postgres`, en cualquier schema, incluido public.
--
-- ESTE ARCHIVO: se ejecuta dentro de BEGIN...ROLLBACK. Crea una función
-- de prueba temporal para poder inspeccionar su pg_proc.proacl real, y
-- la descarta sin dejar rastro (ROLLBACK deshace todo, incluso si algún
-- SELECT intermedio fallara). No contiene ningún cambio permanente.
-- ============================================================

BEGIN;

-- 0. Housekeeping: confirmar que no hay objetos de prueba de
--    investigaciones anteriores contaminando los resultados.
SELECT p.proname, r.rolname AS owner
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r ON r.oid = p.proowner
WHERE n.nspname = 'public' AND p.proname LIKE '\_\_phase2\_3a%';
-- Esperado: 0 filas (o solo verás la que este mismo script crea más
-- abajo, si tu cliente muestra resultados intercalados).

-- 1. Crear la función de prueba: nueva, propiedad de quien ejecuta este
--    script (debe ser postgres, igual que las migraciones).
CREATE FUNCTION public.__phase2_3a_origin_probe()
RETURNS void
LANGUAGE sql
AS $body$ SELECT 1 $body$;

-- ============================================================
-- A. Permisos reales de la función NUEVA (has_function_privilege)
-- ============================================================
SELECT
  'A. has_function_privilege sobre la función NUEVA' AS section,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('postgres',      p.oid, 'EXECUTE') AS postgres_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute,
  has_function_privilege('public',        p.oid, 'EXECUTE') AS public_pseudo_role_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_origin_probe';

-- ============================================================
-- B. pg_proc.proacl CRUDO y DECODIFICADO de la función NUEVA — la
--    fuente de verdad final: esta es literalmente el ACL que quedó
--    grabado en el objeto tras crearse, sin intermediarios.
-- ============================================================
SELECT
  'B.1 proacl crudo (función NUEVA)' AS section,
  p.proacl AS raw_acl
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_origin_probe';

SELECT
  'B.2 proacl DECODIFICADO (función NUEVA)' AS section,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC (pseudo-rol, todos)' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  CASE WHEN a.grantor = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantor) END AS grantor,
  a.privilege_type,
  a.is_grantable
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL aclexplode(p.proacl) AS a(grantor, grantee, privilege_type, is_grantable)
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_origin_probe'
ORDER BY grantee, privilege_type;
-- Si aquí aparece una fila con grantee = 'PUBLIC (pseudo-rol, todos)' y
-- privilege_type = 'EXECUTE', ESO por sí solo explica que anon (y
-- authenticated, y cualquier rol) tenga EXECUTE: PUBLIC no es "nadie
-- pidió acceso", es "todo rol lo tiene automáticamente", sin importar
-- membership. Confirma o descarta la hipótesis "viene de PUBLIC"
-- directamente, con el dato real del objeto.

-- ============================================================
-- C. pg_default_acl COMPLETO para FUNCTIONS — SIN filtrar por schema
--    con INNER JOIN (para no repetir el error de los diagnósticos
--    anteriores) y SIN filtrar por rol, para no descartar nada a priori.
--    LEFT JOIN a pg_namespace + CASE para namespace = 0 (global, sin
--    IN SCHEMA) en vez de excluirlo.
-- ============================================================
SELECT
  'C. pg_default_acl COMPLETO (FUNCTIONS), incluye filas GLOBALES' AS section,
  CASE WHEN d.defaclnamespace = 0 THEN '(GLOBAL — sin IN SCHEMA, aplica a toda la base)'
       ELSE n.nspname END                                   AS applies_to_schema,
  d.defaclrole::regrole::text                                AS default_acl_owner,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_default_acl d
LEFT JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a(grantor, grantee, privilege_type, is_grantable)
WHERE d.defaclobjtype = 'f'
ORDER BY applies_to_schema, default_acl_owner, grantee, privilege_type;
-- ESTA es la consulta que corrige el punto ciego de los diagnósticos
-- anteriores. Si aparece una fila con applies_to_schema = '(GLOBAL...)'
-- y default_acl_owner = 'postgres' y grantee IN ('anon','authenticated'),
-- ESE es el default real que el REVOKE ... IN SCHEMA public de la
-- migración 800 nunca tocó (porque apuntaba a una fila distinta, la
-- schema-específica de public, no a esta global).

-- ============================================================
-- D. Comparación: proacl de una función NUEVA vs. una función EXISTENTE
--    ya endurecida (rate_limit_hit, service_role-only) vs. una función
--    EXISTENTE pública a propósito (prepare_wompi_payment, con GRANT
--    explícito a anon/authenticated). Mismo formato para las tres, para
--    ver si el patrón de grantor/privilegios difiere.
-- ============================================================
SELECT
  'D. proacl decodificado comparativo' AS section,
  fn.label,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  CASE WHEN a.grantor = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantor) END AS grantor,
  a.privilege_type
FROM (
  SELECT p.oid, p.proacl, '1. función NUEVA (__phase2_3a_origin_probe)' AS label
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_origin_probe'
  UNION ALL
  SELECT p.oid, p.proacl, '2. función EXISTENTE service_role-only (rate_limit_hit)'
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'rate_limit_hit'
  UNION ALL
  SELECT p.oid, p.proacl, '3. función EXISTENTE pública a propósito (prepare_wompi_payment)'
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'prepare_wompi_payment'
) fn
CROSS JOIN LATERAL aclexplode(fn.proacl) AS a(grantor, grantee, privilege_type, is_grantable)
ORDER BY fn.label, grantee, privilege_type;

-- ============================================================
-- E. ¿Hay algún event trigger que pueda estar auto-concediendo
--    privilegios en CREATE FUNCTION (mecanismo específico de Supabase o
--    de este proyecto, fuera de ALTER DEFAULT PRIVILEGES por completo)?
-- ============================================================
SELECT
  'E. event triggers instalados' AS section,
  evt.evtname,
  evt.evtevent,
  evt.evtowner::regrole::text AS owner,
  evt.evtfoid::regproc::text AS trigger_function,
  evt.evtenabled,
  evt.evttags
FROM pg_event_trigger evt;
-- Esperado (si no hay mecanismo oculto): 0 filas, o filas cuyo
-- evtfoid claramente no tiene relación con grants/privilegios.

-- ============================================================
-- F. Membership de rol de anon/authenticated/service_role — ¿anon es
--    directa o indirectamente miembro de algún rol con privilegios
--    amplios? (Muy improbable en un proyecto Supabase estándar, pero se
--    verifica con datos, no se asume.)
-- ============================================================
SELECT
  'F. membership de roles (anon/authenticated/service_role)' AS section,
  r.rolname AS role,
  m.rolname AS member_of_role
FROM pg_auth_members am
JOIN pg_roles r ON r.oid = am.member
JOIN pg_roles m ON m.oid = am.roleid
WHERE r.rolname IN ('anon', 'authenticated', 'service_role')
ORDER BY role, member_of_role;
-- Esperado: 0 filas (anon/authenticated/service_role no deberían ser
-- miembros de ningún otro rol en un proyecto Supabase estándar).

-- ============================================================
-- G. Grants explícitos YA existentes sobre la función de prueba (más
--    allá del ACL inicial): confirmar que NO le dimos manualmente
--    ningún GRANT — todo lo que aparezca en B/D para esta función vino
--    exclusivamente del ACL inicial en el momento del CREATE FUNCTION.
-- ============================================================
SELECT
  'G. información de la función NUEVA' AS section,
  p.proname, p.proowner::regrole::text AS owner, p.prosecdef AS security_definer
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_origin_probe';

-- ============================================================
-- Limpieza: deshacer TODO (incluida la función de prueba). No queda
-- ningún objeto ni cambio permanente, pase lo que pase arriba.
-- ============================================================
ROLLBACK;
