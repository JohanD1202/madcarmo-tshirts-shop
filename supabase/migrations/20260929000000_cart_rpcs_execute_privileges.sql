-- ============================================================
-- Migration: privilegios EXECUTE explícitos de las RPC del carrito
-- ============================================================
-- Contexto:
--   Supabase concede EXECUTE por defecto a anon / authenticated /
--   service_role sobre TODA función creada en el esquema `public`
--   (ALTER DEFAULT PRIVILEGES ... GRANT ALL ON FUNCTIONS ...). Las
--   migraciones 20260927000000 (Fase 1) y 20260928000000 (fix 42702) solo
--   hicieron `REVOKE ALL ... FROM PUBLIC`, que NO quita esas concesiones
--   EXPLÍCITAS a anon / authenticated. Resultado: la verificación de Fase 1
--   falla en "anon NO debe poder ejecutar cart_add_item" (y lo mismo
--   aplicaría al resto de las RPC del carrito).
--
--   Esta migración fija, de forma explícita e idempotente, la política de
--   privilegios. NO cambia lógica, contratos, RLS, tablas ni la
--   arquitectura del carrito — SOLO privilegios EXECUTE.
--
-- Política resultante:
--   cart_get, cart_add_item, cart_set_quantity, cart_remove_item,
--   cart_clear, cart_merge_guest_into_account
--       PUBLIC / anon / authenticated : SIN EXECUTE
--       service_role                  : EXECUTE
--   cart_resolve_active_id  (helper interno)
--       PUBLIC / anon / authenticated / service_role : SIN EXECUTE
--       (lo invocan únicamente las funciones SECURITY DEFINER de arriba,
--        que corren como su owner `postgres` y por eso pueden llamarlo aun
--        sin GRANT — mismo patrón que reserve_tshirt_variant_stock /
--        transition_stock_reservation).
--
-- Las firmas (identity arguments) se resuelven EN TIEMPO DE APLICACIÓN con
-- pg_get_function_identity_arguments(p.oid), no se escriben a mano. Para
-- referencia, las esperadas son:
--   cart_resolve_active_id        (uuid, text, boolean)
--   cart_get                      (uuid, text)
--   cart_add_item                 (uuid, text, text, uuid, uuid, text, integer, integer)
--   cart_set_quantity             (uuid, text, text, uuid, uuid, text, integer, integer)
--   cart_remove_item              (uuid, text, text, uuid, uuid, text)
--   cart_clear                    (uuid, text)
--   cart_merge_guest_into_account (uuid, text)
--
-- La migración se auto-verifica: si al terminar alguna RPC sigue siendo
-- ejecutable por anon/authenticated, o service_role no puede ejecutar una
-- RPC pública, o puede ejecutar el helper interno, aborta con RAISE.
-- ============================================================

BEGIN;

DO $$
DECLARE
  c_public_rpcs  CONSTANT TEXT[] := ARRAY[
    'cart_get', 'cart_add_item', 'cart_set_quantity',
    'cart_remove_item', 'cart_clear', 'cart_merge_guest_into_account'
  ];
  c_internal_fns CONSTANT TEXT[] := ARRAY['cart_resolve_active_id'];
  c_all_fns      CONSTANT TEXT[] := c_public_rpcs || c_internal_fns;
  v_fn    TEXT;
  v_rec   RECORD;
  v_sig   TEXT;
  v_count INT;
BEGIN
  -- 0. Todas las funciones esperadas deben existir (si falta alguna, la
  --    migración aborta en vez de "pasar" dejando una RPC sin endurecer).
  FOREACH v_fn IN ARRAY c_all_fns LOOP
    SELECT count(*) INTO v_count
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v_fn;
    IF v_count = 0 THEN
      RAISE EXCEPTION 'Falta public.%() — ¿se aplicaron las migraciones de carrito de Fase 1/2?', v_fn;
    END IF;
  END LOOP;

  -- 1. Aplicar la política a cada overload real de cada nombre.
  FOR v_rec IN
    SELECT p.oid,
           p.proname,
           pg_get_function_identity_arguments(p.oid)     AS args,
           (p.proname = ANY (c_public_rpcs))             AS is_public_rpc
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY (c_all_fns)
  LOOP
    v_sig := format('public.%I(%s)', v_rec.proname, v_rec.args);

    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', v_sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', v_sig);
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', v_sig);

    IF v_rec.is_public_rpc THEN
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', v_sig);
    ELSE
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM service_role', v_sig);
    END IF;

    RAISE NOTICE 'privilegios ajustados: %  (rpc pública: %)', v_sig, v_rec.is_public_rpc;
  END LOOP;

  -- 2. Auto-verificación (aplicar esta migración == verificarla).
  FOR v_rec IN
    SELECT p.oid,
           p.proname,
           (p.proname = ANY (c_public_rpcs)) AS is_public_rpc
    FROM pg_proc p
    WHERE p.pronamespace = 'public'::regnamespace
      AND p.proname = ANY (c_all_fns)
  LOOP
    IF has_function_privilege('anon', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'anon todavía puede ejecutar public.%()', v_rec.proname;
    END IF;
    IF has_function_privilege('authenticated', v_rec.oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'authenticated todavía puede ejecutar public.%()', v_rec.proname;
    END IF;

    IF v_rec.is_public_rpc THEN
      IF NOT has_function_privilege('service_role', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'service_role NO puede ejecutar la RPC pública public.%()', v_rec.proname;
      END IF;
    ELSE
      IF has_function_privilege('service_role', v_rec.oid, 'EXECUTE') THEN
        RAISE EXCEPTION 'service_role NO debería poder ejecutar el helper interno public.%()', v_rec.proname;
      END IF;
    END IF;
  END LOOP;

  RAISE NOTICE 'OK: las 6 RPC de carrito solo las ejecuta service_role; cart_resolve_active_id sin EXECUTE para ningún rol de PostgREST.';
END $$;

COMMIT;
