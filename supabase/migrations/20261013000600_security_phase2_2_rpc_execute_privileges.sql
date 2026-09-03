-- ============================================================
-- SEGURIDAD — FASE 2.2 · Hardening de privilegios EXECUTE de RPC
-- ============================================================
-- CAUSA RAÍZ (confirmada en Fase 2.1 con has_function_privilege):
--   Supabase aplica `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT EXECUTE
--   ON FUNCTIONS TO anon, authenticated, service_role`. Toda función nueva en
--   `public` nace con EXECUTE **explícito** para anon y authenticated. El
--   patrón usado por casi todas las migraciones del proyecto
--   (`REVOKE ALL ... FROM PUBLIC` + `GRANT ... TO service_role`) NO quita
--   esas concesiones explícitas -> funciones pensadas como service_role-only
--   quedaron ejecutables por anon/authenticated vía PostgREST.
--   (Ya corregido puntualmente: 20260929000000 para las RPC de carrito,
--    20261013000000 para create_checkout_order, 20261013000500 para
--    rate_limit_hit. Esta migración cubre el resto.)
--
-- ALCANCE — SOLO PRIVILEGIOS EXECUTE. No toca cuerpos, firmas,
-- SECURITY DEFINER, search_path, RLS, tablas, triggers ni ninguna lógica.
-- No modifica migraciones históricas. Idempotente. Firmas resueltas en
-- tiempo de aplicación con pg_get_function_identity_arguments (cubre
-- sobrecargas). Se auto-verifica con has_function_privilege(): si algún
-- privilegio final no coincide con lo esperado, hace RAISE EXCEPTION y
-- aborta (no puede "pasar en falso").
--
-- CLASIFICACIÓN (auditoría de callers reales — ver el informe de Fase 2.2):
--
--   BUCKET 1 · service_role-only  (llamadas SOLO vía createAdminClient):
--     finalize_wompi_payment_attempt   -- BLOCKER: crear pedido sin pago
--     admin_set_user_role              -- BLOCKER: escalada a admin
--     admin_list_customers             -- PII masiva
--     get_admin_emails                 -- correos de admins
--     consume_checkout_recovery_token  -- snapshot de checkout
--     list_abandoned_cart_attempts_for_mailerlite  -- PII / carritos
--     list_abandoned_carts_for_mailerlite          -- PII / auth.users
--     list_mailerlite_orders_to_settle             -- ids de pedidos/pagos
--     rate_limit_hit                   -- ya en 20261013000500 (re-verificado)
--     release_expired_stock_reservations  -- barrido de stock (backend/cron)
--       -> REVOKE PUBLIC/anon/authenticated ; GRANT service_role
--
--   BUCKET 2 · authenticated + defensa interna  (llamadas vía createClient
--   de sesión; cada función valida is_admin() o auth.uid() adentro):
--     admin_set_tshirt_variant_stock / admin_set_cap_variant_stock /
--     admin_set_low_stock_threshold   -- is_admin() interno
--     respond_pqrsf                    -- is_admin() interno
--     create_return / get_returnable_order_items -- auth.uid() + pedido propio
--     set_default_address              -- auth.uid()
--       -> REVOKE PUBLIC/anon ; GRANT authenticated (service_role se deja
--          como esté: no es un cliente y no aporta superficie)
--
--   BUCKET 3 · público intencional  (parte de una operación pública real):
--     prepare_wompi_payment (guardas M5 internas), create_pqrsf,
--     get_order_tracking, get_pqrsf_status, get_wompi_payment_attempt_status,
--     get_tshirt_variant_availability, get_cap_variant_availability,
--     get_combo_availability, validate_discount_code
--       -> NO se toca ningún privilegio. Solo se verifica que sigan
--          accesibles para anon/authenticated (rule 17).
--
--   BUCKET 4 · helper interno puro  (sin ningún caller directo; solo lo
--   invocan otras funciones SECURITY DEFINER, que corren como su owner y no
--   dependen de GRANT — mismo criterio que cart_resolve_active_id):
--     evaluate_discount_code, reserve_tshirt_variant_stock,
--     reserve_cap_variant_stock, transition_stock_reservation
--       -> REVOKE ALL de PUBLIC/anon/authenticated/service_role
--
-- NO se tocan (evaluadas y excluidas a propósito):
--   * is_admin()  -> DEBE seguir siendo EXECUTE-able por anon/authenticated:
--       las ~70 policies RLS `USING (public.is_admin())` lo requieren. Solo
--       devuelve un boolean sobre el usuario actual; no es superficie de
--       ataque. Se verifica que SIGA accesible.
--   * cart_get/add_item/set_quantity/remove_item/clear/merge_guest_into_account,
--     cart_resolve_active_id -> ya endurecidas en 20260929000000. Se re-verifican.
--   * funciones de trigger (RETURNS TRIGGER: set_updated_at, handle_new_user,
--     log_*_status_history, set_*_reference, prevent_*, enforce_*, etc.):
--     PostgREST NO expone funciones que devuelven `trigger` como RPC -> sin
--     superficie de ataque vía PostgREST. Fuera de alcance de esta fase.
--   * helpers puros no sensibles: normalize_city_name, within_business_days,
--     within_calendar_days, get_shipping_rate.
-- ============================================================

BEGIN;

DO $$
DECLARE
  -- Bucket 1
  c_service_only  CONSTANT TEXT[] := ARRAY[
    'finalize_wompi_payment_attempt', 'admin_set_user_role', 'admin_list_customers',
    'get_admin_emails', 'consume_checkout_recovery_token',
    'list_abandoned_cart_attempts_for_mailerlite', 'list_abandoned_carts_for_mailerlite',
    'list_mailerlite_orders_to_settle', 'rate_limit_hit', 'release_expired_stock_reservations'
  ];
  -- Bucket 2
  c_auth_only     CONSTANT TEXT[] := ARRAY[
    'admin_set_tshirt_variant_stock', 'admin_set_cap_variant_stock', 'admin_set_low_stock_threshold',
    'respond_pqrsf', 'create_return', 'get_returnable_order_items', 'set_default_address'
  ];
  -- Bucket 3
  c_public_rpcs   CONSTANT TEXT[] := ARRAY[
    'prepare_wompi_payment', 'create_pqrsf', 'get_order_tracking', 'get_pqrsf_status',
    'get_wompi_payment_attempt_status', 'get_tshirt_variant_availability',
    'get_cap_variant_availability', 'get_combo_availability', 'validate_discount_code'
  ];
  -- Bucket 4
  c_internal_only CONSTANT TEXT[] := ARRAY[
    'evaluate_discount_code', 'reserve_tshirt_variant_stock', 'reserve_cap_variant_stock',
    'transition_stock_reservation'
  ];
  c_all_managed   CONSTANT TEXT[] := c_service_only || c_auth_only || c_public_rpcs || c_internal_only;

  v_fn   TEXT;
  v_rec  RECORD;
  v_sig  TEXT;
  v_n    INT;
BEGIN
  -- 0. Todas las funciones esperadas deben existir.
  FOREACH v_fn IN ARRAY c_all_managed LOOP
    SELECT count(*) INTO v_n
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v_fn;
    IF v_n = 0 THEN
      RAISE EXCEPTION 'Falta public.%() — ¿faltan migraciones previas?', v_fn;
    END IF;
  END LOOP;

  -- 1. Aplicar la política a cada sobrecarga real.
  FOR v_rec IN
    SELECT p.oid, p.proname, pg_get_function_identity_arguments(p.oid) AS args
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY (c_all_managed)
  LOOP
    v_sig := format('public.%I(%s)', v_rec.proname, v_rec.args);

    IF v_rec.proname = ANY (c_service_only) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);

    ELSIF v_rec.proname = ANY (c_auth_only) THEN
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', v_sig);

    ELSIF v_rec.proname = ANY (c_public_rpcs) THEN
      -- Público a propósito: NO se toca nada (rule 17). Solo se verifica
      -- abajo que siga accesible para anon/authenticated.
      NULL;

    ELSE  -- c_internal_only
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_sig);
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', v_sig);
    END IF;

    RAISE NOTICE 'privilegios ajustados: %', v_sig;
  END LOOP;

  -- 2. Auto-verificación (aplicar == verificar).
  FOR v_rec IN
    SELECT p.oid, p.proname
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY (c_all_managed)
  LOOP
    IF v_rec.proname = ANY (c_service_only) THEN
      IF has_function_privilege('anon', v_rec.oid, 'EXECUTE')
         OR has_function_privilege('authenticated', v_rec.oid, 'EXECUTE')
         OR has_function_privilege('public', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'FASE 2.2 FALLA: public.%() sigue siendo ejecutable por un cliente (esperado: solo service_role)', v_rec.proname;
      END IF;
      IF NOT has_function_privilege('service_role', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'FASE 2.2 FALLA: service_role perdió EXECUTE sobre public.%()', v_rec.proname;
      END IF;

    ELSIF v_rec.proname = ANY (c_auth_only) THEN
      IF has_function_privilege('anon', v_rec.oid, 'EXECUTE')
         OR has_function_privilege('public', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'FASE 2.2 FALLA: public.%() ejecutable por anon/PUBLIC (esperado: solo authenticated)', v_rec.proname;
      END IF;
      IF NOT has_function_privilege('authenticated', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'FASE 2.2 FALLA: authenticated NO puede ejecutar public.%()', v_rec.proname;
      END IF;

    ELSIF v_rec.proname = ANY (c_public_rpcs) THEN
      IF NOT has_function_privilege('anon', v_rec.oid, 'EXECUTE')
         OR NOT has_function_privilege('authenticated', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'FASE 2.2 FALLA: public.%() dejó de ser accesible para anon/authenticated (es público a propósito)', v_rec.proname;
      END IF;

    ELSE  -- c_internal_only
      IF has_function_privilege('anon', v_rec.oid, 'EXECUTE')
         OR has_function_privilege('authenticated', v_rec.oid, 'EXECUTE')
         OR has_function_privilege('public', v_rec.oid, 'EXECUTE')
         OR has_function_privilege('service_role', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'FASE 2.2 FALLA: helper interno public.%() sigue siendo ejecutable por algún rol de PostgREST', v_rec.proname;
      END IF;
    END IF;
  END LOOP;

  -- 3. Comprobaciones de NO-regresión sobre funciones que NO se tocan.
  --    is_admin() DEBE seguir accesible (RLS depende de ello).
  SELECT p.oid INTO v_rec FROM pg_proc p
  WHERE p.pronamespace = 'public'::regnamespace AND p.proname = 'is_admin' LIMIT 1;
  IF FOUND THEN
    IF NOT has_function_privilege('authenticated', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'FASE 2.2 FALLA: is_admin() dejó de ser ejecutable por authenticated (rompería RLS)';
    END IF;
  END IF;

  --    Las RPC de carrito deben seguir siendo service_role-only (20260929000000).
  FOR v_rec IN
    SELECT p.oid, p.proname FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY (ARRAY['cart_get','cart_add_item','cart_set_quantity','cart_remove_item','cart_clear','cart_merge_guest_into_account'])
  LOOP
    IF has_function_privilege('anon', v_rec.oid, 'EXECUTE')
       OR has_function_privilege('authenticated', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'FASE 2.2 FALLA: la RPC de carrito public.%() volvió a ser ejecutable por un cliente', v_rec.proname;
    END IF;
  END LOOP;

  RAISE NOTICE 'FASE 2.2 OK: % funciones RPC clasificadas y verificadas con has_function_privilege() (buckets 1/2/4 endurecidos; bucket 3 público sin cambios; carrito e is_admin re-verificados).', array_length(c_all_managed, 1);
END $$;

COMMIT;
