-- ============================================================
-- FASE 2.3A — DIAGNÓSTICO DEL BLOQUEO 42501 (100% READ-ONLY)
-- ============================================================
-- Contexto del fallo real en Supabase SQL Editor al aplicar
-- 20261013000700_security_phase2_3a_revoke_default_function_execute.sql:
--
--   ERROR: 42501: permission denied to change default privileges
--   CONTEXT: SQL statement "ALTER DEFAULT PRIVILEGES FOR ROLE
--            supabase_admin IN SCHEMA public REVOKE EXECUTE ON FUNCTIONS
--            FROM anon, authenticated"
--
-- Este archivo NO contiene ALTER / GRANT / REVOKE / CREATE / DROP /
-- UPDATE / INSERT / DELETE. Solo SELECT. Es seguro de ejecutar completo
-- en el SQL Editor de Supabase: no modifica absolutamente nada.
--
-- Objetivo: obtener del catálogo real del proyecto los datos necesarios
-- para diseñar (en un paso POSTERIOR, no en este) la migración
-- correctiva — sin repetir el error de la migración anterior, que trató
-- a `supabase_admin` igual que al owner real de las funciones de
-- negocio del proyecto.
-- ============================================================


-- ============================================================
-- PASO 3 — INFORMACIÓN DE SESIÓN
-- ============================================================

-- 3.1 Identidad de la sesión que ejecuta este script (y, por extensión,
--     la que ejecutaría la migración en el mismo SQL Editor).
SELECT current_user, session_user, current_role;

-- 3.2 Atributos del rol de sesión y de los roles relevantes del
--     proyecto: ¿alguno es superusuario? ¿puede crear roles? ¿puede
--     iniciar sesión? Esto explica por qué ciertos ALTER DEFAULT
--     PRIVILEGES funcionan para unos roles y para otros no.
SELECT
  rolname,
  rolsuper,
  rolinherit,
  rolcreaterole,
  rolcreatedb,
  rolcanlogin,
  rolreplication,
  rolbypassrls
FROM pg_roles
WHERE rolname IN (
  'postgres', 'supabase_admin', 'supabase_storage_admin',
  'authenticator', 'anon', 'authenticated', 'service_role', current_user
)
ORDER BY rolname;

-- 3.3 Membresías de rol de la sesión actual: ¿de qué roles es miembro
--     (directa o indirectamente) `current_user`? Si `supabase_admin` NO
--     aparece aquí, es la confirmación directa de por qué el ALTER
--     DEFAULT PRIVILEGES FOR ROLE supabase_admin fue rechazado.
SELECT
  r.rolname  AS session_role,
  m.rolname  AS member_of_role,
  am.admin_option
FROM pg_auth_members am
JOIN pg_roles r ON r.oid = am.member
JOIN pg_roles m ON m.oid = am.roleid
WHERE r.rolname = current_user
ORDER BY member_of_role;


-- ============================================================
-- PASO 4 — OWNERS DE FUNCIONES EN public, DISTINGUIENDO
-- EXTENSIÓN vs. PROYECTO (Madcarmo)
-- ============================================================
-- pg_depend.deptype = 'e' marca que el objeto pertenece a una extensión
-- (fue creado por CREATE EXTENSION, se elimina si se hace DROP
-- EXTENSION). Si una función NO tiene esa fila de dependencia, no vino
-- de una extensión — es, por eliminación, una función propia del
-- proyecto (creada directamente por una migración de este repo).

SELECT
  p.proname                                   AS function_name,
  pg_get_function_identity_arguments(p.oid)   AS identity_arguments,
  r.rolname                                   AS owner,
  pg_get_function_result(p.oid)               AS return_type,
  p.prokind                                   AS prokind,  -- f=function p=procedure a=aggregate w=window
  p.prosecdef                                 AS security_definer,
  (e.extname IS NOT NULL)                     AS belongs_to_extension,
  e.extname                                   AS extension_name
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r      ON r.oid = p.proowner
LEFT JOIN pg_depend d    ON d.objid = p.oid AND d.deptype = 'e'
LEFT JOIN pg_extension e ON e.oid = d.refobjid
WHERE n.nspname = 'public'
ORDER BY belongs_to_extension, owner, function_name;

-- 4.A — Resumen: funciones de EXTENSIÓN por owner y extensión.
SELECT
  r.rolname AS owner,
  e.extname AS extension_name,
  count(*)  AS n_functions,
  array_agg(p.proname ORDER BY p.proname) AS function_names
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r      ON r.oid = p.proowner
JOIN pg_depend d      ON d.objid = p.oid AND d.deptype = 'e'
JOIN pg_extension e   ON e.oid = d.refobjid
WHERE n.nspname = 'public'
GROUP BY r.rolname, e.extname
ORDER BY owner, extension_name;

-- 4.B — Resumen: funciones PROPIAS DEL PROYECTO (sin dependencia de
-- extensión) por owner. Este es el conjunto que de verdad importa para
-- la Fase 2.3A: son las funciones que las migraciones de este repo
-- crean y seguirán creando.
SELECT
  r.rolname AS owner,
  count(*)  AS n_functions,
  array_agg(p.proname ORDER BY p.proname) AS function_names
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r      ON r.oid = p.proowner
LEFT JOIN pg_depend d ON d.objid = p.oid AND d.deptype = 'e'
WHERE n.nspname = 'public'
  AND d.objid IS NULL
GROUP BY r.rolname
ORDER BY n_functions DESC;


-- ============================================================
-- PASO 5 — DEFAULT PRIVILEGES REALES (pg_default_acl), DECODIFICADOS
-- ============================================================
-- pg_default_acl.defaclacl es un aclitem[] crudo (ilegible a simple
-- vista). aclexplode() lo decodifica fila por fila en
-- (grantor, grantee, privilege_type, is_grantable) — grantee = 0
-- significa el pseudo-rol PUBLIC. Esta es la fuente de verdad de qué
-- recibirá EXECUTE una función FUTURA, no has_function_privilege() sobre
-- funciones ya existentes.

-- 5.1 ACL cruda, sin decodificar, por owner del default (defaclrole).
SELECT
  d.defaclrole::regrole::text AS default_acl_owner,
  n.nspname                   AS schema,
  CASE d.defaclobjtype
    WHEN 'r' THEN 'tables' WHEN 'S' THEN 'sequences'
    WHEN 'f' THEN 'functions' WHEN 'T' THEN 'types'
    WHEN 'n' THEN 'schemas' ELSE d.defaclobjtype::text
  END AS object_type,
  d.defaclacl AS raw_acl
FROM pg_default_acl d
JOIN pg_namespace n ON n.oid = d.defaclnamespace
WHERE n.nspname = 'public'
ORDER BY object_type, default_acl_owner;

-- 5.2 ACL DECODIFICADA (la respuesta directa a "qué rol tiene EXECUTE
-- por defecto sobre funciones nuevas de public, y quién es el owner
-- dueño de ese default"). Filtrado a FUNCTIONS únicamente.
SELECT
  d.defaclrole::regrole::text                                   AS default_acl_owner,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_default_acl d
JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a(grantor, grantee, privilege_type, is_grantable)
WHERE n.nspname = 'public'
  AND d.defaclobjtype = 'f'
ORDER BY default_acl_owner, grantee, privilege_type;
-- Lectura esperada: una fila por cada (owner, grantee, privilegio).
-- Si aparece una fila con grantee = 'anon' o 'authenticated' y
-- privilege_type = 'EXECUTE', ESE default_acl_owner es el rol cuyo
-- default hay que revocar. Comparar ese nombre contra el resultado de
-- 4.B (owner de las funciones propias del proyecto).


-- ============================================================
-- PASO 6 — PRIVILEGIOS EFECTIVOS SOBRE FUNCIONES YA EXISTENTES
-- (contexto adicional, NO es la fuente de verdad para funciones futuras
-- — esa es la sección 5.2 de arriba)
-- ============================================================

-- 6.1 has_function_privilege(): privilegio real y efectivo (incluye
-- membership de roles, a diferencia de information_schema).
SELECT
  p.proname,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute,
  has_function_privilege('public',        p.oid, 'EXECUTE') AS public_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'rate_limit_hit', 'get_order_tracking', 'is_admin',
    'prepare_wompi_payment', 'finalize_wompi_payment_attempt',
    'cart_get', 'admin_list_customers'
  )
ORDER BY p.proname;

-- 6.2 Contraste explícito con information_schema (solo para evidenciar
-- por qué NO debe usarse como única fuente: no distingue privilegios
-- heredados vía membership de rol de los directos).
SELECT grantee, routine_name, privilege_type
FROM information_schema.routine_privileges
WHERE routine_schema = 'public'
  AND routine_name IN ('rate_limit_hit', 'prepare_wompi_payment')
  AND grantee IN ('anon', 'authenticated', 'service_role', 'PUBLIC')
ORDER BY routine_name, grantee;


-- ============================================================
-- PASO 7 — EXTENSIONES: ¿POR QUÉ APARECE supabase_admin COMO OWNER?
-- ============================================================

-- 7.1 Inventario de extensiones instaladas y su owner + schema.
SELECT
  e.extname,
  r.rolname AS extension_owner,
  n.nspname AS extension_schema
FROM pg_extension e
JOIN pg_roles r ON r.oid = e.extowner
JOIN pg_namespace n ON n.oid = e.extnamespace
ORDER BY extension_schema, e.extname;

-- 7.2 CONCLUSIÓN EXPLÍCITA solicitada: de todas las funciones que
-- supabase_admin posee en public, ¿cuántas vienen de una extensión y
-- cuántas son funciones propias del proyecto (sin pg_depend deptype='e')?
SELECT
  r.rolname                                                        AS owner,
  count(*) FILTER (WHERE d.objid IS NOT NULL)                      AS n_extension_functions,
  array_agg(DISTINCT e.extname) FILTER (WHERE d.objid IS NOT NULL) AS extensions_involved,
  count(*) FILTER (WHERE d.objid IS NULL)                          AS n_project_functions,
  array_agg(p.proname) FILTER (WHERE d.objid IS NULL)              AS project_function_names
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r      ON r.oid = p.proowner
LEFT JOIN pg_depend d    ON d.objid = p.oid AND d.deptype = 'e'
LEFT JOIN pg_extension e ON e.oid = d.refobjid
WHERE n.nspname = 'public'
  AND r.rolname = 'supabase_admin'
GROUP BY r.rolname;
-- Lectura esperada (hipótesis a confirmar): n_extension_functions > 0
-- (unaccent / pg_trgm / btree_gist instaladas sin WITH SCHEMA explícito
-- en varias migraciones de este repo) y n_project_functions = 0.
-- Si n_project_functions > 0, esos nombres concretos SÍ deben
-- investigarse antes de excluir a supabase_admin de la migración
-- correctiva.


-- ============================================================
-- PASO 8 — CAPACIDAD REAL DE MODIFICAR CADA DEFAULT ACL
-- ============================================================
-- ALTER DEFAULT PRIVILEGES FOR ROLE X exige que current_user SEA X, o
-- sea MIEMBRO de X (con capacidad de heredar/actuar como X), o sea
-- superusuario. No exige ni usa "ownership de objetos" como criterio:
-- que supabase_admin posea funciones en public no le da a `postgres`
-- ningún privilegio sobre los defaults de supabase_admin.

-- 8.1 pg_has_role(): el chequeo exacto que PostgreSQL aplica
-- internamente para decidir si current_user puede actuar en nombre de
-- cada rol relevante ('MEMBER' = pertenece; 'USAGE' = puede usar sus
-- privilegios sin SET ROLE explícito, según herencia).
SELECT
  rolname AS target_role,
  pg_has_role(current_user, rolname, 'MEMBER') AS current_user_is_member,
  pg_has_role(current_user, rolname, 'USAGE')  AS current_user_can_use_privileges
FROM pg_roles
WHERE rolname IN ('postgres', 'supabase_admin', 'supabase_storage_admin', 'authenticator', current_user)
ORDER BY target_role;
-- Si current_user_is_member = false para supabase_admin, es la
-- confirmación catalogada de la causa del 42501: no es un bug ni una
-- mala configuración, es el límite de plataforma de Supabase (postgres,
-- el rol expuesto al cliente, no es miembro de supabase_admin, el rol
-- de control-plane interno).

-- ============================================================
-- FIN — este archivo no ejecuta ningún ALTER/GRANT/REVOKE/CREATE/DROP.
-- ============================================================
