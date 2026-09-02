-- ============================================================
-- SEGURIDAD — FASE 1 · C1 (CRITICAL)
-- Revoca la ejecución de public.create_checkout_order() a los clientes
-- ============================================================
-- Hallazgo (auditoría): `public.create_checkout_order(...)` es una función
-- `SECURITY DEFINER` que crea `orders` (status = 'confirmed') + `order_items`
-- + `payment` (status = 'pending') EN UNA SOLA TRANSACCIÓN, SIN ninguna
-- verificación de pago. Es el checkout ANTERIOR a la integración de Wompi.
-- Última definición: 20260824000000_fix_create_checkout_order_regression.sql,
-- que la dejó con `GRANT EXECUTE ... TO authenticated, anon`. Ninguna
-- migración posterior la revocó ni la eliminó.
--
-- Verificado en el repo ANTES de esta migración:
--   * Firma actual (única sobrecarga): 19 parámetros
--       (p_recipient_name, p_recipient_document_type, p_recipient_document_number,
--        p_shipping_department, p_shipping_city, p_shipping_address,
--        p_shipping_neighborhood, p_shipping_complement, p_shipping_notes,
--        p_shipping_phone, p_customer_name, p_customer_email,
--        p_customer_document, p_customer_phone, p_subtotal, p_discount,
--        p_total, p_payment_provider, p_items JSONB)
--   * NINGÚN caller: cero `.rpc('create_checkout_order', ...)` en la app
--     (solo comentarios — confirmado también en 20260912000000, línea 70) y
--     ninguna función SQL la invoca (`PERFORM`/`SELECT`).
--   * El flujo de producción vigente NO la usa:
--       Checkout -> prepare_wompi_payment -> Wompi -> webhook APPROVED
--               -> finalize_wompi_payment_attempt -> Order legítima
--     `prepare_wompi_payment` copió a propósito su lógica de precios
--     (ver COMMENT de 20260825010000).
--
-- ACCIÓN (mínima y quirúrgica — preferencia explícita del pedido: REVOKE,
-- no DROP): se revoca EXECUTE a `PUBLIC`, `anon` y `authenticated` de TODA
-- sobrecarga de la función que exista en el catálogo. NO se hace DROP: la
-- función permanece (por si algún proceso interno de confianza / futura
-- herramienta la necesitara ejecutar con `service_role` o superusuario, que
-- no se ven afectados por este REVOKE). Un DROP FUNCTION es un candidato
-- limpio para una fase posterior de limpieza, no para esta remediación.
--
-- Idempotente: revocar un permiso ya revocado es un no-op. El bucle cubre
-- cualquier número de sobrecargas sin depender de la firma exacta.
--
-- NO toca: prepare_wompi_payment, finalize_wompi_payment_attempt, el
-- webhook, orders/order_items/payment, RLS, reservas de stock, ni ninguna
-- otra función. `service_role` (webhook/servidor) conserva su acceso
-- (Supabase lo exceptúa; además ninguna sobrecarga tenía GRANT explícito a
-- service_role, pero un superusuario/propietario sigue pudiendo ejecutarla).
-- ============================================================

BEGIN;

DO $$
DECLARE
  r RECORD;
  v_count INT := 0;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public'
      AND p.proname = 'create_checkout_order'
  LOOP
    EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', r.sig);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM anon', r.sig);
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM authenticated', r.sig);
    v_count := v_count + 1;
    RAISE NOTICE 'C1: EXECUTE de % revocado a PUBLIC/anon/authenticated', r.sig;
  END LOOP;

  IF v_count = 0 THEN
    -- La función no existe en este entorno (p. ej. una base recreada sin
    -- las migraciones legacy): nada que revocar, y tampoco es un error.
    RAISE NOTICE 'C1: public.create_checkout_order no existe en el catálogo — nada que revocar.';
  END IF;
END $$;

-- Comentario de rastreo en cualquier sobrecarga viva, para que quede claro
-- en el catálogo por qué la función ya no es alcanzable por clientes.
DO $$
DECLARE
  r RECORD;
BEGIN
  FOR r IN
    SELECT p.oid::regprocedure AS sig
    FROM pg_proc p
    JOIN pg_namespace n ON n.oid = p.pronamespace
    WHERE n.nspname = 'public' AND p.proname = 'create_checkout_order'
  LOOP
    EXECUTE format(
      'COMMENT ON FUNCTION %s IS %L',
      r.sig,
      'OBSOLETA (checkout pre-Wompi). EXECUTE revocado a anon/authenticated en 20261013000000 (SEGURIDAD FASE 1 · C1): creaba orders confirmadas sin verificación de pago. El flujo vigente es prepare_wompi_payment -> finalize_wompi_payment_attempt (service_role). No la reactives; para eliminarla del todo, DROP FUNCTION en una fase de limpieza.'
    );
  END LOOP;
END $$;

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   -- 1. Ya no debe haber GRANT de EXECUTE a anon/authenticated:
--   SELECT grantee, privilege_type
--   FROM information_schema.routine_privileges
--   WHERE specific_schema = 'public'
--     AND routine_name = 'create_checkout_order';
--   -- Esperado: 0 filas para grantee IN ('anon','authenticated','PUBLIC').
--
--   -- 2. Desde el rol anon/authenticated (o vía PostgREST con la anon key):
--   --    POST /rest/v1/rpc/create_checkout_order  -> 401/403 "permission denied
--   --    for function create_checkout_order". Ya NO crea ningún pedido.
--
--   -- 3. El checkout real sigue igual: un pago APPROVED de Wompi (sandbox)
--   --    crea la orden vía finalize_wompi_payment_attempt (sin cambios).
-- ============================================================
