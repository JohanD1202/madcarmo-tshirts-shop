-- ============================================================
-- VERIFICACIÓN MANUAL — FASE 2.2 · privilegios EXECUTE de RPC
-- ============================================================
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de aplicar:
--   20260929000000_cart_rpcs_execute_privileges.sql   (carrito, ya existente)
--   20261013000000_security_phase1_c1_revoke_create_checkout_order.sql
--   20261013000500_security_phase2_1_rate_limit_hit_execute_privileges.sql
--   20261013000600_security_phase2_2_rpc_execute_privileges.sql
--
-- Fuente autoritativa: has_function_privilege() (NO information_schema).
-- No persiste datos.
-- ============================================================


-- ------------------------------------------------------------
-- 1. Tabla legible: función | anon | authenticated | public | service_role
-- ------------------------------------------------------------
SELECT
  p.proname                                                   AS function,
  pg_get_function_identity_arguments(p.oid)                    AS args,
  has_function_privilege('anon',          p.oid, 'EXECUTE')    AS anon,
  has_function_privilege('authenticated', p.oid, 'EXECUTE')    AS authenticated,
  has_function_privilege('public',        p.oid, 'EXECUTE')    AS "public",
  has_function_privilege('service_role',  p.oid, 'EXECUTE')    AS service_role
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND p.proname IN (
    -- Bucket 1 · service_role-only
    'finalize_wompi_payment_attempt','admin_set_user_role','admin_list_customers',
    'get_admin_emails','consume_checkout_recovery_token',
    'list_abandoned_cart_attempts_for_mailerlite','list_abandoned_carts_for_mailerlite',
    'list_mailerlite_orders_to_settle','rate_limit_hit','release_expired_stock_reservations',
    -- Bucket 2 · authenticated + defensa interna
    'admin_set_tshirt_variant_stock','admin_set_cap_variant_stock','admin_set_low_stock_threshold',
    'respond_pqrsf','create_return','get_returnable_order_items','set_default_address',
    -- Bucket 3 · público intencional
    'prepare_wompi_payment','create_pqrsf','get_order_tracking','get_pqrsf_status',
    'get_wompi_payment_attempt_status','get_tshirt_variant_availability',
    'get_cap_variant_availability','get_combo_availability','validate_discount_code',
    -- Bucket 4 · helper interno puro
    'evaluate_discount_code','reserve_tshirt_variant_stock','reserve_cap_variant_stock',
    'transition_stock_reservation',
    -- No tocadas — referencia
    'is_admin','cart_get','cart_add_item','cart_set_quantity','cart_remove_item',
    'cart_clear','cart_merge_guest_into_account','cart_resolve_active_id'
  )
ORDER BY p.proname;


-- ------------------------------------------------------------
-- 2. ASSERTs — falla si alguna función tiene privilegios incorrectos
-- ------------------------------------------------------------
DO $$
DECLARE
  c_service_only  CONSTANT TEXT[] := ARRAY[
    'finalize_wompi_payment_attempt','admin_set_user_role','admin_list_customers',
    'get_admin_emails','consume_checkout_recovery_token',
    'list_abandoned_cart_attempts_for_mailerlite','list_abandoned_carts_for_mailerlite',
    'list_mailerlite_orders_to_settle','rate_limit_hit','release_expired_stock_reservations'];
  c_auth_only     CONSTANT TEXT[] := ARRAY[
    'admin_set_tshirt_variant_stock','admin_set_cap_variant_stock','admin_set_low_stock_threshold',
    'respond_pqrsf','create_return','get_returnable_order_items','set_default_address'];
  c_public_rpcs   CONSTANT TEXT[] := ARRAY[
    'prepare_wompi_payment','create_pqrsf','get_order_tracking','get_pqrsf_status',
    'get_wompi_payment_attempt_status','get_tshirt_variant_availability',
    'get_cap_variant_availability','get_combo_availability','validate_discount_code'];
  c_internal_only CONSTANT TEXT[] := ARRAY[
    'evaluate_discount_code','reserve_tshirt_variant_stock','reserve_cap_variant_stock',
    'transition_stock_reservation'];
  c_cart          CONSTANT TEXT[] := ARRAY[
    'cart_get','cart_add_item','cart_set_quantity','cart_remove_item','cart_clear','cart_merge_guest_into_account'];
  v RECORD;
BEGIN
  FOR v IN
    SELECT p.oid, p.proname FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY (c_service_only || c_auth_only || c_public_rpcs || c_internal_only || c_cart)
  LOOP
    IF v.proname = ANY (c_service_only) OR v.proname = ANY (c_cart) THEN
      ASSERT NOT has_function_privilege('anon', v.oid, 'EXECUTE'),
        format('FALLA: anon ejecuta %s (esperado: solo service_role)', v.proname);
      ASSERT NOT has_function_privilege('authenticated', v.oid, 'EXECUTE'),
        format('FALLA: authenticated ejecuta %s (esperado: solo service_role)', v.proname);
      ASSERT NOT has_function_privilege('public', v.oid, 'EXECUTE'),
        format('FALLA: PUBLIC ejecuta %s', v.proname);
      IF v.proname = ANY (c_service_only) THEN
        ASSERT has_function_privilege('service_role', v.oid, 'EXECUTE'),
          format('FALLA: service_role NO ejecuta %s', v.proname);
      END IF;

    ELSIF v.proname = ANY (c_auth_only) THEN
      ASSERT NOT has_function_privilege('anon', v.oid, 'EXECUTE'),
        format('FALLA: anon ejecuta %s (esperado: solo authenticated)', v.proname);
      ASSERT NOT has_function_privilege('public', v.oid, 'EXECUTE'),
        format('FALLA: PUBLIC ejecuta %s', v.proname);
      ASSERT has_function_privilege('authenticated', v.oid, 'EXECUTE'),
        format('FALLA: authenticated NO ejecuta %s', v.proname);

    ELSIF v.proname = ANY (c_public_rpcs) THEN
      ASSERT has_function_privilege('anon', v.oid, 'EXECUTE'),
        format('FALLA: anon NO ejecuta %s (es público a propósito)', v.proname);
      ASSERT has_function_privilege('authenticated', v.oid, 'EXECUTE'),
        format('FALLA: authenticated NO ejecuta %s (es público a propósito)', v.proname);

    ELSE  -- c_internal_only
      ASSERT NOT has_function_privilege('anon', v.oid, 'EXECUTE'),
        format('FALLA: anon ejecuta el helper interno %s', v.proname);
      ASSERT NOT has_function_privilege('authenticated', v.oid, 'EXECUTE'),
        format('FALLA: authenticated ejecuta el helper interno %s', v.proname);
      ASSERT NOT has_function_privilege('public', v.oid, 'EXECUTE'),
        format('FALLA: PUBLIC ejecuta el helper interno %s', v.proname);
      ASSERT NOT has_function_privilege('service_role', v.oid, 'EXECUTE'),
        format('FALLA: service_role ejecuta el helper interno %s', v.proname);
    END IF;
  END LOOP;

  -- is_admin() debe seguir accesible para RLS.
  FOR v IN SELECT p.oid, p.proname FROM pg_proc p
           WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'is_admin'
  LOOP
    ASSERT has_function_privilege('authenticated', v.oid, 'EXECUTE'),
      'FALLA: is_admin() dejó de ser ejecutable por authenticated (rompería RLS)';
  END LOOP;

  RAISE NOTICE 'FASE 2.2 OK: todos los privilegios EXECUTE coinciden con lo esperado.';
END $$;


-- ------------------------------------------------------------
-- 3. BLOCKERS — mensaje explícito
-- ------------------------------------------------------------
DO $$
DECLARE v RECORD; v_bad BOOLEAN := false;
BEGIN
  FOR v IN
    SELECT p.oid, p.proname FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname IN ('finalize_wompi_payment_attempt','admin_set_user_role')
  LOOP
    IF has_function_privilege('anon', v.oid, 'EXECUTE')
       OR has_function_privilege('authenticated', v.oid, 'EXECUTE') THEN
      RAISE WARNING 'BLOCKER: % es ejecutable por un cliente', v.proname;
      v_bad := true;
    END IF;
  END LOOP;
  IF v_bad THEN
    RAISE EXCEPTION 'FASE 2.2 NO CERRADA: hay funciones BLOCKER ejecutables por clientes';
  END IF;
  RAISE NOTICE 'BLOCKERS OK: finalize_wompi_payment_attempt y admin_set_user_role NO son ejecutables por clientes.';
END $$;


-- ------------------------------------------------------------
-- 4. (informativo) TODAS las funciones public.* que siguen siendo
--    ejecutables por anon o authenticated — para revisión ojo-humano.
-- ------------------------------------------------------------
SELECT
  p.proname,
  pg_get_function_identity_arguments(p.oid) AS args,
  pg_get_function_result(p.oid)             AS returns,
  p.prosecdef                              AS security_definer,
  has_function_privilege('anon', p.oid, 'EXECUTE')          AS anon,
  has_function_privilege('authenticated', p.oid, 'EXECUTE') AS authenticated
FROM pg_proc p
JOIN pg_namespace n ON n.oid = p.pronamespace
WHERE n.nspname = 'public'
  AND pg_get_function_result(p.oid) <> 'trigger'   -- PostgREST no expone trigger fns
  AND (has_function_privilege('anon', p.oid, 'EXECUTE')
       OR has_function_privilege('authenticated', p.oid, 'EXECUTE'))
ORDER BY p.proname;
-- Esperado: solo los del Bucket 3 + is_admin + helpers puros
-- (normalize_city_name, within_business_days, within_calendar_days,
--  get_shipping_rate). Cualquier otra fila = revisar.
