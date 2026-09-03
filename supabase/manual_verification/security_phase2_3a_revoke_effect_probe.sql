-- ============================================================
-- FASE 2.3A — INVESTIGACIÓN: ¿por qué `anon` conserva EXECUTE sobre una
-- función NUEVA de `postgres` incluso DESPUÉS de
--   ALTER DEFAULT PRIVILEGES FOR ROLE postgres IN SCHEMA public
--   REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;
-- ============================================================
-- 100% dentro de BEGIN...ROLLBACK. No hace COMMIT. No modifica nada de
-- forma permanente. No toca funciones existentes, supabase_admin,
-- service_role, tablas, secuencias, tipos, otras schemas, ni TypeScript.
--
-- DISEÑO: se crean DOS funciones de prueba en la MISMA transacción —
-- una ANTES del REVOKE y otra DESPUÉS — para aislar si el REVOKE
-- realmente cambia lo que reciben las funciones creadas después de él,
-- o si el problema es anterior/independiente del REVOKE en sí.
--
-- Para PUBLIC: PostgreSQL trata PUBLIC como pseudo-grantee especial, NO
-- como fila de pg_roles — `has_function_privilege('public', ...)`
-- lanzaría "role PUBLIC does not exist". Se investiga exclusivamente vía
-- aclexplode() (grantee = 0 representa PUBLIC) y vía acldefault(), que
-- es la función interna de PostgreSQL que define el ACL "de fallback"
-- cuando proacl es NULL — para funciones, ese fallback hardcodeado
-- SIEMPRE incluye EXECUTE para PUBLIC, independientemente de cualquier
-- pg_default_acl. Si proacl termina NULL en la función nueva, este es
-- el mecanismo (documentado, no especulativo) que explicaría el
-- resultado sin que pg_default_acl tenga nada que ver.
-- ============================================================

BEGIN;

-- 0. Sesión (para todo el resto de este archivo).
SELECT 'sesión' AS section, current_user, session_user, current_role;

-- 0.b Housekeeping: nada de investigaciones anteriores debe seguir vivo.
SELECT '0.b — objetos de prueba preexistentes (esperado: 0 filas)' AS section,
       p.proname, r.rolname AS owner
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r ON r.oid = p.proowner
WHERE n.nspname = 'public' AND p.proname LIKE '\_\_phase2\_3a%';

-- ============================================================
-- 1. FUNCIÓN DE PRUEBA "ANTES" — creada ANTES de tocar el default.
-- ============================================================
CREATE FUNCTION public.__phase2_3a_probe_before()
RETURNS void LANGUAGE sql AS $body$ SELECT 1 $body$;

-- 1.a permisos efectivos de la función "antes"
SELECT '1.a ANTES del REVOKE — has_function_privilege() sobre probe_before' AS section,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('postgres',      p.oid, 'EXECUTE') AS postgres_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_before';

-- 1.b proacl crudo + flag NULL explícito (NO se pierde silenciosamente
-- si es NULL: aquí SIEMPRE hay 1 fila, con is_null_acl visible).
SELECT '1.b ANTES del REVOKE — proacl crudo de probe_before' AS section,
  p.proacl AS raw_acl,
  (p.proacl IS NULL) AS is_null_acl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_before';

-- 1.c proacl DECODIFICADO — LEFT JOIN (no CROSS JOIN): si proacl es
-- NULL, aclexplode(NULL) no produce filas, y con LEFT JOIN igual
-- obtenemos 1 fila con columnas NULL, dejando explícito "sin ACL propio
-- / usa el fallback hardcodeado de Postgres" en vez de desaparecer del
-- resultado (que es justo la ambigüedad que dejó sin resolver la
-- investigación anterior).
SELECT '1.c ANTES del REVOKE — proacl decodificado de probe_before' AS section,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' WHEN a.grantee IS NULL THEN NULL ELSE pg_get_userbyid(a.grantee) END AS grantee,
  CASE WHEN a.grantor = 0 THEN 'PUBLIC' WHEN a.grantor IS NULL THEN NULL ELSE pg_get_userbyid(a.grantor) END AS grantor,
  a.privilege_type,
  a.is_grantable
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN LATERAL aclexplode(p.proacl) AS a(grantor, grantee, privilege_type, is_grantable) ON true
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_before';

-- ============================================================
-- 2. pg_default_acl ANTES del REVOKE — decodificado, CON grantor
--    (el diagnóstico previo nunca mostró el grantor de cada aclitem;
--    puede ser relevante si el grant original NO lo hizo `postgres`).
-- ============================================================
SELECT '2. pg_default_acl ANTES del REVOKE (postgres/public/functions), con grantor' AS section,
  d.defaclrole::regrole::text AS default_acl_owner,
  CASE WHEN a.grantor = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantor) END AS grantor,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_default_acl d
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a(grantor, grantee, privilege_type, is_grantable)
WHERE d.defaclnamespace = 'public'::regnamespace
  AND d.defaclobjtype = 'f'
  AND d.defaclrole = 'postgres'::regrole;

-- ============================================================
-- 3. EL REVOKE (el mismo statement de la migración 800, sin cambios).
-- ============================================================
ALTER DEFAULT PRIVILEGES FOR ROLE postgres
IN SCHEMA public
REVOKE EXECUTE ON FUNCTIONS FROM anon, authenticated;

-- ============================================================
-- 4. pg_default_acl DESPUÉS del REVOKE, ANTES de crear ninguna función
--    nueva. Esto es exactamente el paso 2 que pediste: comprobar si el
--    REVOKE realmente quitó las entradas anon/authenticated de la fila.
-- ============================================================
SELECT '4. pg_default_acl DESPUÉS del REVOKE, antes de crear función (postgres/public/functions)' AS section,
  d.defaclrole::regrole::text AS default_acl_owner,
  CASE WHEN a.grantor = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantor) END AS grantor,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_default_acl d
LEFT JOIN LATERAL aclexplode(d.defaclacl) AS a(grantor, grantee, privilege_type, is_grantable) ON true
WHERE d.defaclnamespace = 'public'::regnamespace
  AND d.defaclobjtype = 'f'
  AND d.defaclrole = 'postgres'::regrole;
-- Si esta fila desapareció por completo (0 filas), significa que tras
-- el REVOKE el ACL quedó vacío/NULL y Postgres BORRÓ la fila de
-- pg_default_acl entera (comportamiento normal cuando un default ACL
-- queda sin ninguna concesión) — en ese caso, la PRÓXIMA función nueva
-- ya NO tendría fila que consultar, y caería en acldefault() (bloque
-- 1.d) — que da EXECUTE a PUBLIC. Esto sería la causa exacta.
-- Si la fila persiste con SOLO postgres/service_role, el REVOKE
-- funcionó como se espera y el problema está en otro lado (a confirmar
-- con el bloque 6).

-- ============================================================
-- 5. FUNCIÓN DE PRUEBA "DESPUÉS" — creada DESPUÉS del REVOKE, en la
--    misma transacción.
-- ============================================================
CREATE FUNCTION public.__phase2_3a_probe_after()
RETURNS void LANGUAGE sql AS $body$ SELECT 1 $body$;

-- 5.a permisos efectivos de la función "después" — ESTE es el chequeo
--     que hace fallar a la migración 800.
SELECT '5.a DESPUÉS del REVOKE — has_function_privilege() sobre probe_after' AS section,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('postgres',      p.oid, 'EXECUTE') AS postgres_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute,
  p.proowner::regrole::text AS owner
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_after';

-- 5.b proacl crudo + flag NULL explícito de la función "después"
SELECT '5.b DESPUÉS del REVOKE — proacl crudo de probe_after' AS section,
  p.proacl AS raw_acl,
  (p.proacl IS NULL) AS is_null_acl
FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_after';

-- 5.c proacl DECODIFICADO de la función "después" (LEFT JOIN: si es
-- NULL, se ve explícito, no desaparece).
SELECT '5.c DESPUÉS del REVOKE — proacl decodificado de probe_after' AS section,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' WHEN a.grantee IS NULL THEN NULL ELSE pg_get_userbyid(a.grantee) END AS grantee,
  CASE WHEN a.grantor = 0 THEN 'PUBLIC' WHEN a.grantor IS NULL THEN NULL ELSE pg_get_userbyid(a.grantor) END AS grantor,
  a.privilege_type,
  a.is_grantable
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN LATERAL aclexplode(p.proacl) AS a(grantor, grantee, privilege_type, is_grantable) ON true
WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_after';

-- ============================================================
-- 6. OTRAS VÍAS por las que `anon` podría tener EXECUTE efectivo,
--    investigadas con catálogo real (no con has_function_privilege
--    sobre el pseudo-grantee PUBLIC, que da error de rol inexistente).
-- ============================================================

-- 6.a ¿anon es miembro (directo o indirecto) de algún rol con
--     privilegios amplios?
SELECT '6.a membership de anon/authenticated' AS section,
  r.rolname AS role, m.rolname AS member_of_role, am.admin_option
FROM pg_auth_members am
JOIN pg_roles r ON r.oid = am.member
JOIN pg_roles m ON m.oid = am.roleid
WHERE r.rolname IN ('anon', 'authenticated')
ORDER BY role, member_of_role;

-- 6.b atributos de rol de anon (¿es superusuario? ¿bypassrls? — no
--     debería, pero se confirma con datos, no se asume).
SELECT '6.b atributos de rol' AS section,
  rolname, rolsuper, rolinherit, rolbypassrls, rolcreaterole
FROM pg_roles
WHERE rolname IN ('anon', 'authenticated', 'postgres', 'service_role');

-- 6.c privilegios del schema public en sí (USAGE, no EXECUTE — pero se
--     re-confirma para descartar que USAGE esté siendo malinterpretado
--     como habilitador de EXECUTE por alguna vía).
SELECT '6.c ACL del schema public' AS section, nspacl FROM pg_namespace WHERE nspname = 'public';

-- 6.d event triggers (mecanismo de Supabase/del proyecto que
--     auto-conceda privilegios en DDL, fuera de ALTER DEFAULT
--     PRIVILEGES por completo).
SELECT '6.d event triggers' AS section,
  evtname, evtevent, evtowner::regrole::text AS owner,
  evtfoid::regproc::text AS trigger_function, evtenabled
FROM pg_event_trigger;

-- 6.e comparación final lado a lado: probe_before vs. probe_after —
--     mismo formato, para ver la diferencia (o ausencia de ella) de un
--     vistazo.
SELECT '6.e comparación probe_before vs probe_after' AS section,
  fn.label,
  has_function_privilege('anon', fn.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', fn.oid, 'EXECUTE') AS authenticated_execute,
  (fn.proacl IS NULL) AS proacl_is_null
FROM (
  SELECT p.oid, p.proacl, 'probe_before (creada ANTES del REVOKE)' AS label
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_before'
  UNION ALL
  SELECT p.oid, p.proacl, 'probe_after (creada DESPUÉS del REVOKE)'
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = '__phase2_3a_probe_after'
) fn;

-- ============================================================
-- 7. ACL de FALLBACK hardcodeado de PostgreSQL (acldefault()) — SOLO SI
--    proacl resultó NULL en el bloque 5.b tiene sentido este bloque:
--    para funciones, el fallback SIEMPRE da EXECUTE a PUBLIC. Va al
--    final, aislado, porque `acldefault()` no está expuesta como
--    función SQL invocable en todas las versiones de PostgreSQL — si
--    esta consulta da "function acldefault(...) does not exist", es
--    inofensivo: ignora este bloque, ya tienes en 5.b/5.c el dato real
--    (que es la fuente de verdad) y en 1.d ya no hace falta más.
SELECT '7. ACL de FALLBACK hardcodeado de Postgres para functions, owner=postgres (acldefault) — solo relevante si 5.b dio proacl NULL' AS section,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type
FROM (SELECT acldefault('f'::"char", (SELECT oid FROM pg_roles WHERE rolname = 'postgres')) AS default_acl) x
CROSS JOIN LATERAL aclexplode(x.default_acl) AS a(grantor, grantee, privilege_type, is_grantable);

-- ============================================================
-- Limpieza explícita (además del ROLLBACK, por si acaso).
-- ============================================================
DROP FUNCTION IF EXISTS public.__phase2_3a_probe_before();
DROP FUNCTION IF EXISTS public.__phase2_3a_probe_after();

ROLLBACK;
