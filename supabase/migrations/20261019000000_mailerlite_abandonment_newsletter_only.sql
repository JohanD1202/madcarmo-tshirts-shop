-- ============================================================
-- Migration: "Pago Abandonado" / "Carrito Abandonado" SOLO para
-- suscriptores ACTIVOS del Newsletter de Madcarmo
-- ============================================================
-- Regla de negocio: un correo de abandono (MailerLite) solo puede salir si
-- el email destinatario está suscrito HOY al Newsletter de Madcarmo. Quien
-- no lo está nunca llega a MailerLite (ni order, ni subscriber, ni correo).
--
-- Fuente de verdad: public.newsletter_subscribers
--   * identidad = email (UNIQUE, siempre en minúsculas — ver
--     20260819010000). profile_id es best-effort/NULLable y NO se usa:
--     en la BD real ninguna fila confirmada tiene profile_id.
--   * activo = status = 'confirmed' (ver COMMENT de la columna en
--     20260819000000: "Solo confirmed es un suscriptor activo").
--     'pending' (legado) y 'unsubscribed' NO son elegibles.
--   * Baja -> status='unsubscribed' -> deja de ser elegible en el siguiente
--     barrido. Re-suscripción -> la misma fila vuelve a 'confirmed' ->
--     vuelve a ser elegible.
--
-- Cambio MÍNIMO: CREATE OR REPLACE de las dos RPC con la MISMA firma y el
-- MISMO RETURNS TABLE (no crea overloads, conserva owner y ACL). El cuerpo
-- es copia literal del vigente:
--   * list_abandoned_cart_attempts_for_mailerlite <- 20260924000000
--   * list_abandoned_carts_for_mailerlite         <- 20261012000000
-- (ninguna migración posterior las redefine) + UNA condición nueva
-- `AND EXISTS (newsletter_subscribers ... status = 'confirmed')`.
-- La detección de abandono (ventana, dedupe por identidad, supresión por
-- compra/pago, stock_conflict, sent_at/attempts, activity_at_send) no cambia.
--
-- Pago Abandonado: el filtro se aplica DESPUÉS del DISTINCT ON por
-- identidad, sobre el email del intento más reciente (customer_email del
-- checkout_payload) — sirve igual para invitados (profile_id NULL) y
-- autenticados, y nunca "salta" a un intento más viejo con otro email.
-- Carrito Abandonado: sobre el email de auth.users (el mismo al que va el
-- correo).
--
-- No toca tablas, columnas, triggers, Wompi, checkout, newsletter ni cron.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. list_abandoned_cart_attempts_for_mailerlite (Pago Abandonado)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(
  p_after_hours INT DEFAULT 24,
  p_limit       INT DEFAULT 50
)
RETURNS TABLE (
  payment_attempt_id UUID,
  checkout_payload   JSONB,
  updated_at         TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH open_attempts AS (
    SELECT
      pa.id,
      pa.profile_id,
      pa.checkout_payload,
      pa.updated_at,
      lower(NULLIF(TRIM(pa.checkout_payload->>'customer_email'), '')) AS email_key,
      COALESCE(
        pa.profile_id::TEXT,
        lower(NULLIF(TRIM(pa.checkout_payload->>'customer_email'), ''))
      ) AS identity_key
    FROM public.payment_attempts pa
    WHERE pa.order_id IS NULL
      AND pa.status NOT IN ('approved', 'stock_conflict')
  ),
  latest_per_identity AS (
    SELECT DISTINCT ON (oa.identity_key)
      oa.id, oa.profile_id, oa.checkout_payload, oa.updated_at, oa.email_key, oa.identity_key
    FROM open_attempts oa
    WHERE oa.identity_key IS NOT NULL
    ORDER BY oa.identity_key, oa.updated_at DESC
  )
  SELECT lpi.id, lpi.checkout_payload, lpi.updated_at
  FROM latest_per_identity lpi
  WHERE lpi.updated_at < NOW() - make_interval(hours => GREATEST(p_after_hours, 0))
    -- nunca compró (pedido no cancelado de esta identidad)
    AND NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.status <> 'cancelled'
        AND (
          (lpi.profile_id IS NOT NULL AND o.profile_id = lpi.profile_id)
          OR (lpi.email_key IS NOT NULL AND lower(o.customer_email) = lpi.email_key)
        )
    )
    -- nunca pagó (intento approved / stock_conflict de esta identidad)
    AND NOT EXISTS (
      SELECT 1 FROM public.payment_attempts pa2
      WHERE pa2.status IN ('approved', 'stock_conflict')
        AND (
          (lpi.profile_id IS NOT NULL AND pa2.profile_id = lpi.profile_id)
          OR (lpi.email_key IS NOT NULL
              AND lower(NULLIF(TRIM(pa2.checkout_payload->>'customer_email'), '')) = lpi.email_key)
        )
    )
    -- todavía no enviado a MailerLite (o con reintentos agotados)
    AND NOT EXISTS (
      SELECT 1 FROM public.mailerlite_abandoned_cart_events e
      WHERE e.payment_attempt_id = lpi.id
        AND (e.sent_at IS NOT NULL OR e.attempts >= 5)
    )
    -- carrito con al menos un item y un email válido
    AND lpi.email_key IS NOT NULL
    AND jsonb_typeof(lpi.checkout_payload->'items') = 'array'
    AND jsonb_array_length(lpi.checkout_payload->'items') > 0
    -- NUEVO (20261019000000): solo suscriptores ACTIVOS del Newsletter,
    -- por email (invitados incluidos)
    AND EXISTS (
      SELECT 1 FROM public.newsletter_subscribers ns
      WHERE lower(ns.email) = lpi.email_key
        AND ns.status = 'confirmed'
    )
  ORDER BY lpi.updated_at ASC
  LIMIT GREATEST(p_limit, 0);
$$;

COMMENT ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) IS 'Carritos abandonados pendientes de enviar a MailerLite. Misma definición que admin_list_customers (una fila por identidad, intento no convertido más reciente, ventana sobre updated_at, sin compra ni pago, stock_conflict excluido) + excluye lo ya enviado / con reintentos agotados + SOLO si el customer_email es suscriptor confirmed del Newsletter (20261019000000). SECURITY DEFINER, EXECUTE solo service_role.';

-- ------------------------------------------------------------
-- 2. list_abandoned_carts_for_mailerlite (Carrito Abandonado)
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.list_abandoned_carts_for_mailerlite(
  p_after_minutes INT DEFAULT 60,
  p_limit         INT DEFAULT 50
)
RETURNS TABLE (
  cart_id          UUID,
  profile_id       UUID,
  email            TEXT,
  full_name        TEXT,
  phone            TEXT,
  last_activity_at TIMESTAMPTZ
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    c.id,
    c.profile_id,
    lower(NULLIF(TRIM(u.email), '')) AS email,
    NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.second_name, p.last_name, p.second_last_name)), '') AS full_name,
    NULLIF(TRIM(p.phone), '') AS phone,
    c.last_activity_at
  FROM public.carts c
  JOIN auth.users u        ON u.id = c.profile_id
  LEFT JOIN public.profiles p ON p.id = c.profile_id
  WHERE c.status = 'active'
    AND c.profile_id IS NOT NULL
    AND c.last_activity_at < NOW() - make_interval(mins => GREATEST(p_after_minutes, 0))
    AND NULLIF(TRIM(u.email), '') IS NOT NULL
    AND EXISTS (SELECT 1 FROM public.cart_items ci WHERE ci.cart_id = c.id)
    -- nunca compró (pedido no cancelado de este usuario)
    AND NOT EXISTS (
      SELECT 1 FROM public.orders o
      WHERE o.profile_id = c.profile_id
        AND o.status <> 'cancelled'
    )
    -- nunca pagó (intento approved / stock_conflict de este usuario)
    AND NOT EXISTS (
      SELECT 1 FROM public.payment_attempts pa
      WHERE pa.profile_id = c.profile_id
        AND pa.status IN ('approved', 'stock_conflict')
    )
    -- no avanzó a checkout DESPUÉS de la última edición del carrito: si hay
    -- un intento de pago no convertido tan o más reciente que la última
    -- actividad del carrito, ese cliente está (o estuvo) en el embudo de
    -- pago -> lo cubre "Pago Abandonado", no "Carrito Abandonado".
    AND NOT EXISTS (
      SELECT 1 FROM public.payment_attempts pa2
      WHERE pa2.profile_id = c.profile_id
        AND pa2.order_id IS NULL
        AND pa2.updated_at >= c.last_activity_at
    )
    -- todavía no enviado para el ciclo de abandono vigente (o reintentos agotados)
    AND NOT EXISTS (
      SELECT 1 FROM public.mailerlite_abandoned_cart_sends s
      WHERE s.cart_id = c.id
        AND (
          s.attempts >= 5
          OR (s.sent_at IS NOT NULL AND c.last_activity_at <= s.activity_at_send)
        )
    )
    -- NUEVO (20261019000000): solo suscriptores ACTIVOS del Newsletter,
    -- por el email de la cuenta (el mismo al que va el correo)
    AND EXISTS (
      SELECT 1 FROM public.newsletter_subscribers ns
      WHERE lower(ns.email) = lower(NULLIF(TRIM(u.email), ''))
        AND ns.status = 'confirmed'
    )
  ORDER BY c.last_activity_at ASC
  LIMIT GREATEST(p_limit, 0);
$$;

COMMENT ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) IS 'Carritos persistentes (public.carts) abandonados de usuarios autenticados pendientes de enviar a MailerLite como "Carrito Abandonado". Ventana sobre last_activity_at; excluye compra/pago, checkout ya iniciado (eso es "Pago Abandonado"), y lo ya enviado para el ciclo vigente; SOLO si el email de la cuenta es suscriptor confirmed del Newsletter (20261019000000). SECURITY DEFINER, EXECUTE solo service_role.';

-- ------------------------------------------------------------
-- 3. Privilegios (idénticos a la política "service_only" de 20261013000600).
--    CREATE OR REPLACE ya conserva el ACL; se reafirman por defensa.
-- ------------------------------------------------------------
REVOKE ALL ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) FROM anon;
REVOKE ALL ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) TO service_role;

REVOKE ALL ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) FROM anon;
REVOKE ALL ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) TO service_role;

-- ------------------------------------------------------------
-- 4. Auto-verificación: sin overloads, filtro presente, privilegios OK.
-- ------------------------------------------------------------
DO $$
DECLARE
  v_fn  TEXT;
  v_oid OID;
  v_n   INT;
BEGIN
  FOREACH v_fn IN ARRAY ARRAY['list_abandoned_cart_attempts_for_mailerlite', 'list_abandoned_carts_for_mailerlite'] LOOP
    SELECT count(*) INTO v_n
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v_fn;
    IF v_n <> 1 THEN
      RAISE EXCEPTION 'public.%() tiene % definiciones (esperado: 1, sin overloads)', v_fn, v_n;
    END IF;

    SELECT p.oid INTO v_oid
    FROM pg_proc p WHERE p.pronamespace = 'public'::regnamespace AND p.proname = v_fn;

    IF pg_get_functiondef(v_oid) NOT LIKE '%newsletter_subscribers%'
       OR pg_get_functiondef(v_oid) NOT LIKE '%''confirmed''%' THEN
      RAISE EXCEPTION 'public.%() no contiene el filtro de Newsletter', v_fn;
    END IF;

    IF has_function_privilege('anon', v_oid, 'EXECUTE')
       OR has_function_privilege('authenticated', v_oid, 'EXECUTE')
       OR has_function_privilege('public', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'public.%() es ejecutable por un cliente (esperado: solo service_role)', v_fn;
    END IF;
    IF NOT has_function_privilege('service_role', v_oid, 'EXECUTE') THEN
      RAISE EXCEPTION 'service_role perdió EXECUTE sobre public.%()', v_fn;
    END IF;
  END LOOP;
END;
$$;

COMMIT;
