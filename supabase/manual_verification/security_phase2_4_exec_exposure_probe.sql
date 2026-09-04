-- ============================================================
-- SEC-04 — SCRIPT DE INVESTIGACIÓN (100% SOLO LECTURA)
-- ============================================================
-- Esto NO es una migración. No modifica absolutamente nada: cero ALTER,
-- GRANT, REVOKE, INSERT, UPDATE, DELETE. Es un script de diagnóstico para
-- ejecutar manualmente en el SQL Editor de Supabase, cuyo único propósito
-- es reunir evidencia real de catálogo para responder:
--
--   ¿Un atacante con solo una sesión `anon` o `authenticated` puede
--   invocar alguna función de `public` para hacer algo que no debería?
--
-- No reemplaza el análisis estático del código (qué hace cada función por
-- dentro) — eso se hizo leyendo las migraciones. Esto complementa esa
-- lectura con el estado REAL de privilegios en la base de datos, que es
-- la única fuente de verdad final (el código de la migración dice qué
-- privilegio se INTENTÓ dejar; este script dice qué privilegio HAY hoy).
-- ============================================================


-- ============================================================
-- A. INVENTARIO COMPLETO — toda función de `public`, con owner,
--    SECURITY DEFINER/INVOKER, firma, tipo de retorno, y si PostgREST
--    puede exponerla como RPC (no expone RETURNS TRIGGER).
-- ============================================================
SELECT
  p.proname                                    AS function_name,
  pg_get_function_identity_arguments(p.oid)    AS args,
  pg_get_function_result(p.oid)                AS returns,
  r.rolname                                    AS owner,
  p.prosecdef                                  AS security_definer,
  (p.prorettype = 'trigger'::regtype)          AS is_trigger_function,
  NOT (p.prorettype = 'trigger'::regtype)      AS exposed_via_postgrest_if_granted
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
JOIN pg_roles r      ON r.oid = p.proowner
WHERE n.nspname = 'public'
ORDER BY is_trigger_function, function_name;


-- ============================================================
-- B. PRIVILEGIOS REALES POR ROL — has_function_privilege() para CADA
--    función de public, para anon/authenticated/service_role/PUBLIC.
--    Esta es la fuente de verdad de "¿puede invocarla?", más autoritativa
--    que leer el texto de una migración (confirma lo que quedó
--    efectivamente aplicado, incluso si una migración posterior lo
--    cambió sin que lo notáramos).
-- ============================================================
SELECT
  p.proname                                    AS function_name,
  pg_get_function_identity_arguments(p.oid)    AS args,
  (p.prorettype = 'trigger'::regtype)          AS is_trigger_function,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute,
  has_function_privilege('public',        p.oid, 'EXECUTE') AS public_pseudo_role_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
ORDER BY
  -- Lo más urgente de revisar primero: funciones NO-trigger con EXECUTE
  -- para anon o authenticated.
  (NOT (p.prorettype = 'trigger'::regtype)
    AND (has_function_privilege('anon', p.oid, 'EXECUTE')
         OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))) DESC,
  function_name;


-- ============================================================
-- C. ACL DECODIFICADA (aclexplode) — igual que B, pero mostrando el ACL
--    real fila por fila con grantor, para las funciones NO-trigger que
--    SÍ tienen EXECUTE para anon o authenticated. Permite ver si el
--    privilegio es un GRANT explícito (grantor específico) o quedó de un
--    default privilege heredado.
-- ============================================================
SELECT
  p.proname                                                  AS function_name,
  pg_get_function_identity_arguments(p.oid)                  AS args,
  CASE WHEN a.grantor = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantor) END AS grantor,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
CROSS JOIN LATERAL aclexplode(p.proacl) AS a(grantor, grantee, privilege_type, is_grantable)
WHERE n.nspname = 'public'
  AND p.prorettype <> 'trigger'::regtype
  AND a.privilege_type = 'EXECUTE'
  AND (CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END) IN ('anon', 'authenticated', 'PUBLIC')
ORDER BY function_name, grantee;


-- ============================================================
-- D. CLASIFICACIÓN — cruce contra los buckets ya conocidos de Fase 2.2,
--    para que el resultado diga explícitamente "es esperado" o "REVISAR"
--    en vez de tener que memorizar la lista.
-- ============================================================
WITH bucket3_public_intencional AS (
  SELECT unnest(ARRAY[
    'prepare_wompi_payment', 'create_pqrsf', 'get_order_tracking',
    'get_pqrsf_status', 'get_wompi_payment_attempt_status',
    'get_tshirt_variant_availability', 'get_cap_variant_availability',
    'get_combo_availability', 'validate_discount_code'
  ]) AS proname
),
excepciones_helper AS (
  SELECT unnest(ARRAY[
    'is_admin', 'get_shipping_rate', 'within_business_days',
    'within_calendar_days', 'normalize_city_name'
  ]) AS proname
),
bucket2_auth_defensa_interna AS (
  SELECT unnest(ARRAY[
    'admin_set_tshirt_variant_stock', 'admin_set_cap_variant_stock',
    'admin_set_low_stock_threshold', 'respond_pqrsf', 'create_return',
    'get_returnable_order_items', 'set_default_address'
  ]) AS proname
)
SELECT
  p.proname                                                  AS function_name,
  pg_get_function_identity_arguments(p.oid)                  AS args,
  has_function_privilege('anon',          p.oid, 'EXECUTE')  AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE')  AS authenticated_execute,
  CASE
    WHEN p.prorettype = 'trigger'::regtype THEN 'N/A — trigger, PostgREST no la expone'
    WHEN b3.proname IS NOT NULL THEN 'ESPERADO — bucket 3 (público intencional, Fase 2.2)'
    WHEN exc.proname IS NOT NULL THEN 'ESPERADO — excepción/helper evaluado en Fase 2.2'
    WHEN b2.proname IS NOT NULL AND has_function_privilege('anon', p.oid, 'EXECUTE') THEN 'REVISAR — bucket 2 no debería tener anon_execute'
    WHEN b2.proname IS NOT NULL THEN 'ESPERADO — bucket 2 (authenticated + defensa interna, Fase 2.2)'
    ELSE 'REVISAR'
  END AS clasificacion
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN bucket3_public_intencional b3 ON b3.proname = p.proname
LEFT JOIN excepciones_helper exc        ON exc.proname = p.proname
LEFT JOIN bucket2_auth_defensa_interna b2 ON b2.proname = p.proname
WHERE n.nspname = 'public'
  AND p.prorettype <> 'trigger'::regtype
  AND (has_function_privilege('anon', p.oid, 'EXECUTE') OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
ORDER BY
  CASE WHEN (b3.proname IS NULL AND exc.proname IS NULL AND b2.proname IS NULL) THEN 0 ELSE 1 END,
  function_name;
-- Lectura esperada: TODAS las filas deben caer en bucket3/excepción/
-- bucket2 correcto. Cualquier fila 'REVISAR' es, por definición, una
-- función con EXECUTE público que NO fue clasificada/evaluada en Fase
-- 2.2 — es exactamente lo que esta investigación busca encontrar.


-- ============================================================
-- E. VERIFICACIÓN PUNTUAL — bucket 1 (service_role-only) y carrito:
--    deben dar TODO false para anon/authenticated. Si alguna da true,
--    es un hallazgo CRÍTICO inmediato (regresión de Fase 2.2).
-- ============================================================
SELECT
  p.proname                                                  AS function_name,
  has_function_privilege('anon',          p.oid, 'EXECUTE')  AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE')  AS authenticated_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE')  AS service_role_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    -- Bucket 1
    'finalize_wompi_payment_attempt', 'admin_set_user_role', 'admin_list_customers',
    'get_admin_emails', 'consume_checkout_recovery_token',
    'list_abandoned_cart_attempts_for_mailerlite', 'list_abandoned_carts_for_mailerlite',
    'list_mailerlite_orders_to_settle', 'rate_limit_hit', 'release_expired_stock_reservations',
    -- Carrito (20260929000000)
    'cart_get', 'cart_add_item', 'cart_set_quantity', 'cart_remove_item',
    'cart_clear', 'cart_merge_guest_into_account', 'cart_resolve_active_id',
    -- Obsoleta pero debe seguir cerrada (Fase 1 · C1)
    'create_checkout_order',
    -- Bucket 4 (interno puro, ni siquiera service_role)
    'evaluate_discount_code', 'reserve_tshirt_variant_stock',
    'reserve_cap_variant_stock', 'transition_stock_reservation'
  )
ORDER BY
  (has_function_privilege('anon', p.oid, 'EXECUTE')
   OR has_function_privilege('authenticated', p.oid, 'EXECUTE')) DESC,
  function_name;
-- Lectura esperada: anon_execute = false y authenticated_execute = false
-- en TODAS las filas. Cualquier true acá es un hallazgo CRÍTICO.


-- ============================================================
-- F. is_admin() — debe conservar EXECUTE para authenticated (lo
--    requieren ~70 policies RLS). anon NO debería necesitarlo.
-- ============================================================
SELECT
  p.proname,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'is_admin';


-- ============================================================
-- G. admin_set_user_role — verificación puntual de que SOLO
--    service_role puede invocarla directamente vía PostgREST (la
--    defensa interna del cuerpo de la función se evalúa por lectura de
--    código, no por esta consulta — esto solo confirma la puerta de
--    entrada).
-- ============================================================
SELECT
  p.proname,
  pg_get_function_identity_arguments(p.oid)                 AS args,
  p.prosecdef                                                AS security_definer,
  has_function_privilege('anon',          p.oid, 'EXECUTE')  AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE')  AS authenticated_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE')  AS service_role_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'admin_set_user_role';

-- ============================================================
-- FIN — este archivo no ejecuta ningún ALTER/GRANT/REVOKE/INSERT/
-- UPDATE/DELETE. Es 100% SELECT.
-- ============================================================
