-- ============================================================
-- Migration: fix "column reference status is ambiguous" (42702) en
--            cart_merge_guest_into_account + endurecimiento defensivo
-- ============================================================
-- Contexto:
--   public.cart_merge_guest_into_account (20260927000000) declara
--   RETURNS TABLE (status TEXT, merged_lines INT). En PL/pgSQL esas
--   columnas de salida son variables implícitas, así que un `WHERE status =
--   'active'` SIN cualificar dentro de la función es ambiguo entre la
--   variable de salida `status` y la columna `public.carts.status` ->
--   error 42702 al ejecutarla (lo detecta el script de verificación de
--   Fase 1).
--
--   Corrección: se recrea la función con EXACTAMENTE la misma firma y el
--   mismo contrato (status: reassigned | merged | noop) pero con TODAS las
--   referencias a columnas cualificadas por alias de tabla (c. / ci.). No
--   cambia la API pública ni el comportamiento.
--
--   Se recrea también cart_resolve_active_id con las mismas cualificaciones
--   (no era ambigua — RETURNS UUID, sin columnas de salida — pero es el
--   helper compartido por todas las RPC del carrito y conviene blindarlo).
--
--   Las otras RPC del carrito (cart_get ya estaba cualificada;
--   cart_add_item / cart_set_quantity / cart_remove_item / cart_clear son
--   RETURNS escalar, sin columnas de salida que colisionen, y sus
--   variables locales ya llevan prefijo v_ / p_) NO se tocan: no tienen
--   riesgo de 42702 y recrearlas sólo agregaría superficie de cambio.
--
--   CREATE OR REPLACE conserva los privilegios existentes; aun así se
--   repiten REVOKE/GRANT para que la migración sea autoexplicativa e
--   idempotente.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. cart_resolve_active_id — helper interno (defensivo, sin cambio de
--    comportamiento)
-- ============================================================
CREATE OR REPLACE FUNCTION public.cart_resolve_active_id(
  p_profile_id       UUID,
  p_guest_token_hash TEXT,
  p_create           BOOLEAN
)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_cart_id UUID;
BEGIN
  IF num_nonnulls(p_profile_id, p_guest_token_hash) <> 1 THEN
    RAISE EXCEPTION 'cart_resolve_active_id: se requiere exactamente una identidad (profile_id XOR guest_token_hash)';
  END IF;

  SELECT c.id INTO v_cart_id
  FROM public.carts c
  WHERE c.status = 'active'
    AND ((p_profile_id IS NOT NULL AND c.profile_id = p_profile_id)
      OR (p_guest_token_hash IS NOT NULL AND c.guest_token_hash = p_guest_token_hash))
  FOR UPDATE;

  IF FOUND THEN
    RETURN v_cart_id;
  END IF;

  IF NOT p_create THEN
    RETURN NULL;
  END IF;

  BEGIN
    INSERT INTO public.carts (profile_id, guest_token_hash)
    VALUES (p_profile_id, p_guest_token_hash)
    RETURNING id INTO v_cart_id;
  EXCEPTION WHEN unique_violation THEN
    SELECT c.id INTO v_cart_id
    FROM public.carts c
    WHERE c.status = 'active'
      AND ((p_profile_id IS NOT NULL AND c.profile_id = p_profile_id)
        OR (p_guest_token_hash IS NOT NULL AND c.guest_token_hash = p_guest_token_hash))
    FOR UPDATE;
  END;

  RETURN v_cart_id;
END;
$$;

COMMENT ON FUNCTION public.cart_resolve_active_id(UUID, TEXT, BOOLEAN) IS 'Helper interno de las RPCs de carrito: localiza (con FOR UPDATE) el carrito active de una identidad; lo crea si p_create y no existe, tolerando carreras de creación. Referencias de columna cualificadas (c.). Sin GRANT: solo lo invocan las otras funciones SECURITY DEFINER de carrito.';

REVOKE ALL ON FUNCTION public.cart_resolve_active_id(UUID, TEXT, BOOLEAN) FROM PUBLIC;

-- ============================================================
-- 2. cart_merge_guest_into_account — fix 42702 (referencias cualificadas)
-- ============================================================
-- Misma firma y mismo contrato que 20260927000000. Único cambio: `c.` en
-- cada referencia a public.carts y `ci.` en public.cart_items, para que la
-- columna `status` nunca colisione con la variable de salida `status`.
CREATE OR REPLACE FUNCTION public.cart_merge_guest_into_account(
  p_profile_id       UUID,
  p_guest_token_hash TEXT
)
RETURNS TABLE (status TEXT, merged_lines INT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_guest_id UUID;
  v_acct_id  UUID;
  v_lines    INT := 0;
  v_gi       RECORD;
  v_rows     INT;
BEGIN
  IF p_profile_id IS NULL OR p_guest_token_hash IS NULL THEN
    RAISE EXCEPTION 'cart_merge_guest_into_account: se requieren profile_id y guest_token_hash';
  END IF;

  -- Bloquea todos los carritos active de ambas identidades (serializa
  -- logins concurrentes).
  PERFORM 1
  FROM public.carts c
  WHERE c.status = 'active'
    AND (c.profile_id = p_profile_id OR c.guest_token_hash = p_guest_token_hash)
  FOR UPDATE;

  SELECT c.id INTO v_guest_id
  FROM public.carts c
  WHERE c.status = 'active' AND c.guest_token_hash = p_guest_token_hash;

  IF v_guest_id IS NULL THEN
    RETURN QUERY SELECT 'noop'::TEXT, 0;
    RETURN;
  END IF;

  SELECT c.id INTO v_acct_id
  FROM public.carts c
  WHERE c.status = 'active' AND c.profile_id = p_profile_id;

  IF v_acct_id IS NULL THEN
    BEGIN
      -- Caso A: la cuenta no tiene carrito active -> se reasigna el de invitado.
      UPDATE public.carts AS c
      SET profile_id = p_profile_id, guest_token_hash = NULL, last_activity_at = now()
      WHERE c.id = v_guest_id;

      RETURN QUERY
        SELECT 'reassigned'::TEXT,
               (SELECT count(*)::INT FROM public.cart_items ci WHERE ci.cart_id = v_guest_id);
      RETURN;
    EXCEPTION WHEN unique_violation THEN
      -- Carrera: apareció un carrito active de la cuenta. Releer con lock y
      -- fusionar (Caso B).
      SELECT c.id INTO v_acct_id
      FROM public.carts c
      WHERE c.status = 'active' AND c.profile_id = p_profile_id
      FOR UPDATE;
    END;
  END IF;

  IF v_acct_id IS NULL THEN
    RAISE EXCEPTION 'cart_merge_guest_into_account: estado inesperado (sin carrito de cuenta tras la carrera)';
  END IF;

  -- Caso B: fusión línea por línea (mergeCartsOnLogin -> addOrMergeItem).
  -- El carrito de la cuenta está bloqueado (FOR UPDATE arriba) -> UPDATE-
  -- luego-INSERT por línea es seguro sin ON CONFLICT.
  FOR v_gi IN
    SELECT ci.product_type, ci.product_id, ci.variant_id, ci.size, ci.quantity
    FROM public.cart_items ci
    WHERE ci.cart_id = v_guest_id
  LOOP
    UPDATE public.cart_items AS ci
    SET quantity = ci.quantity + v_gi.quantity, updated_at = now()
    WHERE ci.cart_id = v_acct_id
      AND ci.product_type = v_gi.product_type
      AND ci.product_id = v_gi.product_id
      AND ci.variant_id IS NOT DISTINCT FROM v_gi.variant_id
      AND ci.size IS NOT DISTINCT FROM v_gi.size;

    GET DIAGNOSTICS v_rows = ROW_COUNT;
    IF v_rows = 0 THEN
      INSERT INTO public.cart_items (cart_id, product_type, product_id, variant_id, size, quantity)
      VALUES (v_acct_id, v_gi.product_type, v_gi.product_id, v_gi.variant_id, v_gi.size, v_gi.quantity);
    END IF;

    v_lines := v_lines + 1;
  END LOOP;

  UPDATE public.carts AS c SET status = 'merged'        WHERE c.id = v_guest_id;
  UPDATE public.carts AS c SET last_activity_at = now() WHERE c.id = v_acct_id;

  RETURN QUERY SELECT 'merged'::TEXT, v_lines;
END;
$$;

COMMENT ON FUNCTION public.cart_merge_guest_into_account(UUID, TEXT) IS 'Réplica de mergeCartsOnLogin(): fusiona el carrito de invitado en el de la cuenta al iniciar sesión. Atómico (FOR UPDATE sobre todos los carritos active de ambas identidades) e idempotente (segunda llamada -> noop; el carrito de invitado queda status=merged). Caso A: reasigna el carrito de invitado si la cuenta no tiene uno. Caso B: fusiona línea por línea sumando cantidades. status: noop | reassigned | merged. Referencias de columna cualificadas (c./ci.) para evitar 42702 con la columna de salida `status`. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.cart_merge_guest_into_account(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.cart_merge_guest_into_account(UUID, TEXT) TO service_role;

COMMIT;
