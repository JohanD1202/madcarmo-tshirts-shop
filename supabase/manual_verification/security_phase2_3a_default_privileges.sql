-- ============================================================
-- FASE 2.3A — VERIFICACIÓN DE REGRESIÓN (ejecutar DESPUÉS de aplicar
-- 20261013000800_security_phase2_3a_fix_postgres_default_function_execute.sql)
-- ============================================================
-- Ejecutar en el SQL Editor de Supabase (proyecto real). Todo el archivo
-- es solo SELECT: no modifica nada. Objetivo: confirmar que (A) el
-- default de EXECUTE para FUNCTIONS nuevas propiedad de `postgres` ya no
-- incluye a `authenticated` (y sigue sin incluir a `anon`, que nunca lo
-- tuvo — ver diagnóstico de security_phase2_3a_privilege_blocker.sql),
-- (B) las RPC públicas intencionales siguen accesibles, (C) las RPC
-- críticas siguen cerradas, (D) el carrito sigue cerrado, (E) is_admin()
-- sigue accesible para authenticated, y (F) no hay ninguna función
-- pública inesperada expuesta a anon/authenticated (allowlist).
--
-- NOTA: `20261013000700` (el intento anterior, que iteraba TODOS los
-- owners incluyendo `supabase_admin`) falló con 42501 y NUNCA quedó
-- aplicado — la transacción se revirtió por completo. La migración
-- vigente para esta fase es `20261013000800`, con alcance acotado
-- exclusivamente a `FOR ROLE postgres`.
-- ============================================================

-- A. Default privileges (FUNCTIONS, schema public), DECODIFICADOS con
--    aclexplode() — la fuente de verdad real para funciones futuras, no
--    el ACL crudo ni information_schema. Filtrado a defaclrole =
--    postgres (el owner de las funciones de negocio del proyecto).
--    Esperado tras 20261013000800: postgres=EXECUTE, service_role=
--    EXECUTE; authenticated y anon SIN fila (sin EXECUTE).
SELECT
  d.defaclrole::regrole::text AS default_acl_owner,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type,
  a.is_grantable
FROM pg_default_acl d
JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a(grantor, grantee, privilege_type, is_grantable)
WHERE n.nspname = 'public'
  AND d.defaclobjtype = 'f'
  AND d.defaclrole::regrole::text = 'postgres'
ORDER BY grantee, privilege_type;
-- Esperado: filas para grantee IN ('postgres','service_role') con
-- privilege_type='EXECUTE'. CERO filas para grantee IN
-- ('authenticated','anon','PUBLIC').

-- A.2 — Referencia informativa (NO se toca, fuera de alcance de esta
--       fase): el default ACL de `supabase_admin` puede seguir teniendo
--       EXECUTE para anon/authenticated. Es irrelevante para las
--       funciones de negocio del proyecto porque `supabase_admin` no
--       crea esas funciones (solo funciones instaladas por extensiones
--       como unaccent/pg_trgm/btree_gist — ver PASO 7 de
--       security_phase2_3a_privilege_blocker.sql). Esta consulta es solo
--       para dejar constancia, no debe interpretarse como un fallo.
SELECT
  d.defaclrole::regrole::text AS default_acl_owner,
  CASE WHEN a.grantee = 0 THEN 'PUBLIC' ELSE pg_get_userbyid(a.grantee) END AS grantee,
  a.privilege_type
FROM pg_default_acl d
JOIN pg_namespace n ON n.oid = d.defaclnamespace
CROSS JOIN LATERAL aclexplode(d.defaclacl) AS a(grantor, grantee, privilege_type, is_grantable)
WHERE n.nspname = 'public'
  AND d.defaclobjtype = 'f'
  AND d.defaclrole::regrole::text = 'supabase_admin'
ORDER BY grantee, privilege_type;

-- B. RPCs públicas intencionales — deben seguir siendo ejecutables por
--    anon Y authenticated (rule 17 / Fase 2.2, bucket 3, sin cambios).
SELECT
  p.proname,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'prepare_wompi_payment', 'create_pqrsf', 'get_order_tracking',
    'get_pqrsf_status', 'get_wompi_payment_attempt_status',
    'get_tshirt_variant_availability', 'get_cap_variant_availability',
    'get_combo_availability', 'validate_discount_code'
  )
ORDER BY p.proname;
-- Esperado: anon_execute = true Y authenticated_execute = true en las 9 filas.

-- C. RPCs críticas / service_role-only — deben seguir cerradas para
--    anon/authenticated (Fase 2.2 bucket 1 + Fase 1 C1).
SELECT
  p.proname,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'finalize_wompi_payment_attempt', 'admin_set_user_role',
    'admin_list_customers', 'get_admin_emails',
    'consume_checkout_recovery_token',
    'list_abandoned_cart_attempts_for_mailerlite',
    'list_abandoned_carts_for_mailerlite',
    'list_mailerlite_orders_to_settle', 'rate_limit_hit',
    'release_expired_stock_reservations', 'create_checkout_order'
  )
ORDER BY p.proname;
-- Esperado: anon_execute = false Y authenticated_execute = false en las 11
-- filas (service_role_execute = true, salvo create_checkout_order que no
-- tiene GRANT explícito a service_role — ver 20261013000000).

-- D. RPCs de carrito — deben seguir cerradas para anon/authenticated
--    (20260929000000, re-verificadas en 20261013000600).
SELECT
  p.proname,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  has_function_privilege('service_role',  p.oid, 'EXECUTE') AS service_role_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    'cart_get', 'cart_add_item', 'cart_set_quantity', 'cart_remove_item',
    'cart_clear', 'cart_merge_guest_into_account', 'cart_resolve_active_id'
  )
ORDER BY p.proname;
-- Esperado: anon_execute = false, authenticated_execute = false en las 7;
-- service_role_execute = true salvo cart_resolve_active_id (helper
-- interno, sin EXECUTE para ningún rol de PostgREST).

-- E. is_admin() — authenticated DEBE conservar EXECUTE (lo requieren las
--    policies RLS `USING (public.is_admin())`).
SELECT
  p.proname,
  has_function_privilege('anon',          p.oid, 'EXECUTE') AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public' AND p.proname = 'is_admin';
-- Esperado: authenticated_execute = true.

-- ============================================================
-- F. ALLOWLIST — todas las funciones public.* ejecutables por anon o
--    authenticated, clasificadas. Cualquier fila que aparezca como
--    'REVISAR' es una función NO contemplada en la allowlist/excepciones
--    conocidas y debe auditarse antes de mergear cualquier cambio.
-- ============================================================
WITH allowlist AS (
  SELECT unnest(ARRAY[
    'prepare_wompi_payment', 'create_pqrsf', 'get_order_tracking',
    'get_pqrsf_status', 'get_wompi_payment_attempt_status',
    'get_tshirt_variant_availability', 'get_cap_variant_availability',
    'get_combo_availability', 'validate_discount_code'
  ]) AS proname
),
exceptions AS (
  -- Excepciones evaluadas y justificadas en Fase 2.2 / 2.3A: no son RPC
  -- de negocio, son helpers inocuos o imprescindibles para RLS.
  SELECT unnest(ARRAY[
    'is_admin',            -- requerido por ~70 policies RLS; solo boolean del usuario actual
    'get_shipping_rate',   -- helper de tarifas de envío, no sensible
    'within_business_days',-- helper de fechas (ventana de retracto), no sensible
    'within_calendar_days',-- helper de fechas (ventana de garantía), no sensible
    'normalize_city_name'  -- helper de normalización de texto, no sensible
  ]) AS proname
)
SELECT
  p.proname AS function_name,
  pg_get_function_identity_arguments(p.oid) AS args,
  pg_get_function_result(p.oid) AS returns,
  p.prosecdef AS security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE')          AS anon_execute,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated_execute,
  CASE
    WHEN p.prorettype = 'trigger'::regtype THEN 'N/A (trigger, no expuesta por PostgREST)'
    WHEN a.proname IS NOT NULL THEN 'ALLOWLIST — RPC pública intencional'
    WHEN e.proname IS NOT NULL THEN 'EXCEPCIÓN JUSTIFICADA'
    ELSE 'REVISAR'
  END AS classification
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
LEFT JOIN allowlist a  ON a.proname = p.proname
LEFT JOIN exceptions e ON e.proname = p.proname
WHERE n.nspname = 'public'
  AND (
    has_function_privilege('anon', p.oid, 'EXECUTE')
    OR has_function_privilege('authenticated', p.oid, 'EXECUTE')
  )
ORDER BY
  CASE
    WHEN p.prorettype = 'trigger'::regtype THEN 3
    WHEN a.proname IS NOT NULL THEN 0
    WHEN e.proname IS NOT NULL THEN 1
    ELSE -1  -- 'REVISAR' primero, para que salte a la vista
  END,
  p.proname;
-- Esperado: 0 filas con classification = 'REVISAR'.
-- Cualquier fila 'REVISAR' es una RPC nueva/existente ejecutable por un
-- cliente de PostgREST que NO fue evaluada — tratarla como hallazgo de
-- seguridad y NO ignorarla.
-- ============================================================

-- ============================================================
-- CONVENCIÓN PARA FUTURAS MIGRACIONES (documentado también en el
-- reporte de cierre de Fase 2.3A)
-- ============================================================
-- Tras esta migración, una función NUEVA en public NACE sin EXECUTE para
-- anon ni authenticated (solo conserva el default de service_role). Por
-- lo tanto:
--
--   * RPC pública (debe ser invocable desde el cliente):
--       GRANT EXECUTE ON FUNCTION public.mi_rpc(...) TO anon, authenticated;
--     (o solo a `authenticated` si no debe ser accesible sin sesión).
--
--   * RPC privada / service_role-only (createAdminClient(), webhook, cron):
--       NO añadir ningún GRANT a anon ni authenticated. El default de
--       service_role ya la deja ejecutable desde el servidor.
--
--   * Función admin invocable desde cliente autenticado:
--       GRANT EXECUTE ... TO authenticated;
--     y DEBE incluir una defensa interna con public.is_admin() (o
--     auth.uid() para "recurso propio del usuario"), igual que
--     admin_set_tshirt_variant_stock / respond_pqrsf / create_return.
--
-- Regla general: NUNCA confiar en el default de privilegios para decidir
-- si una RPC queda expuesta. El default ahora es "cerrado por defecto"
-- para anon/authenticated — pero la exposición intencional siempre debe
-- declararse con un GRANT EXECUTE explícito en la misma migración que
-- crea la función, no depender de una fase de hardening posterior.
-- ============================================================
