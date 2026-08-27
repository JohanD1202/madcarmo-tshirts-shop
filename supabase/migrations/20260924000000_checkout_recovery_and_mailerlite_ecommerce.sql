-- ============================================================
-- Migration: recuperación de carrito abandonado + tracking de la
--            integración con MailerLite E-commerce API
-- ============================================================
-- Contexto:
--   Cuando un checkout queda ABANDONADO según la definición YA existente
--   (ver lib/constants/abandoned_cart.ts y la RPC admin_list_customers de
--   20260923000000: payment_attempts.order_id IS NULL, status NOT IN
--   ('approved','stock_conflict'), updated_at más viejo que la ventana, sin
--   pedido no cancelado y sin intento approved/stock_conflict para esa
--   identidad), Madcarmo envía a MailerLite un "order" en estado `pending`
--   vía su E-commerce API. Es MailerLite quien reconoce el carrito
--   abandonado y dispara su automatización "Carrito abandonado" (el correo
--   ya está diseñado allá; este código NO envía ningún correo).
--
--   El correo lleva un botón "FINALIZAR PEDIDO" cuyo destino es un enlace
--   de RECUPERACIÓN de Madcarmo: /carrito/recuperar/<token>. El token es
--   aleatorio (256 bits), con expiración, y apunta al snapshot ya preciado
--   que vive en payment_attempts.checkout_payload. Al abrirlo, Madcarmo
--   reconstruye el carrito en el navegador y lleva al checkout — NUNCA crea
--   un pedido: el cliente vuelve a pasar por el pago.
--
-- Esta migración NO toca payment_attempts, orders, el flujo de Wompi, el
-- newsletter ni stock. Solo agrega 3 tablas de apoyo (RLS deny-all, igual
-- que newsletter_confirmation_tokens) y 2 funciones SECURITY DEFINER.
--
-- ESQUEMA REAL AUDITADO:
--   * payment_attempts.status -> ('pending','approved','declined','voided',
--       'error','stock_conflict')  (20260825000000 + 20260906020000)
--   * orders.status -> ('confirmed','packed','shipped','delivered','cancelled')
--   * payment_attempts.checkout_payload (JSONB) -> WompiCheckoutPayload
--       (types/database.ts): customer_email/name/phone, subtotal, discount,
--       discount_code_amount, shipping_cost, total, items[] con
--       product_id/product_type/variant_id/quantity/unit_price/product_name/
--       color/size/image_url/product_reference.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. checkout_recovery_tokens — enlace "FINALIZAR PEDIDO"
-- ------------------------------------------------------------
-- Un token por (envío de) carrito abandonado. token_hash = sha256(token en
-- claro) — el token en claro solo vive en la URL del correo, nunca acá
-- (mismo criterio que newsletter_confirmation_tokens). Expira; se puede
-- revocar poniendo revoked_at. used_at es informativo (no se fuerza un
-- solo uso: el enlace sigue sirviendo mientras no expire ni se revoque, así
-- el cliente puede recargar la página de recuperación).
CREATE TABLE public.checkout_recovery_tokens (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  token_hash         TEXT NOT NULL UNIQUE,
  payment_attempt_id UUID NOT NULL REFERENCES public.payment_attempts(id) ON DELETE CASCADE,
  expires_at         TIMESTAMPTZ NOT NULL,
  used_at            TIMESTAMPTZ,
  revoked_at         TIMESTAMPTZ,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_checkout_recovery_tokens_payment_attempt_id
  ON public.checkout_recovery_tokens (payment_attempt_id);

COMMENT ON TABLE public.checkout_recovery_tokens IS 'Tokens del botón "FINALIZAR PEDIDO" del correo de carrito abandonado de MailerLite. token_hash = sha256(token); el token en claro solo viaja en la URL del correo. Apunta al snapshot preciado de payment_attempts.checkout_payload. Expira/revocable. RLS deny-all: solo service_role.';
COMMENT ON COLUMN public.checkout_recovery_tokens.used_at IS 'Primer uso del enlace (informativo). NO se fuerza un solo uso: el enlace vale mientras no expire ni se revoque.';

ALTER TABLE public.checkout_recovery_tokens ENABLE ROW LEVEL SECURITY;
-- Sin policies: igual que newsletter_confirmation_tokens / payment_attempts.
-- RLS habilitada + cero policies = nadie vía PostgREST con session key;
-- service_role sigue accediendo (Supabase lo exceptúa por diseño).

-- ------------------------------------------------------------
-- 2. mailerlite_ecommerce_products — mapeo producto local -> producto MailerLite
-- ------------------------------------------------------------
-- La E-commerce Orders API de MailerLite referencia cada línea por
-- `ecommerce_product_id` (un id que MailerLite genera al crear el producto
-- vía su Products API). Sincronización PEREZOSA: solo se crea/consulta el
-- producto en MailerLite cuando aparece en un carrito abandonado que se va
-- a enviar. Este mapeo evita recrearlo en cada envío.
CREATE TABLE public.mailerlite_ecommerce_products (
  id                     UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  product_type           TEXT NOT NULL CHECK (product_type IN ('tshirt', 'cap', 'combo')),
  product_id             UUID NOT NULL,
  mailerlite_product_id  TEXT NOT NULL,
  synced_at              TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (product_type, product_id)
);

COMMENT ON TABLE public.mailerlite_ecommerce_products IS 'Mapeo (product_type, product_id de Madcarmo) -> ecommerce_product_id de la tienda MailerLite 98157. Poblado de forma perezosa por lib/services/abandoned_cart_mailerlite_service.ts al enviar un carrito abandonado. RLS deny-all: solo service_role.';

ALTER TABLE public.mailerlite_ecommerce_products ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 3. mailerlite_abandoned_cart_events — idempotencia del envío
-- ------------------------------------------------------------
-- Una fila por payment_attempt enviado (o intentado). La E-commerce API de
-- MailerLite no expone un id de idempotencia propio, así que el tracking es
-- local: mientras sent_at esté poblado (o se agoten los reintentos), ese
-- carrito NO se vuelve a enviar. Ver list_abandoned_cart_attempts_for_mailerlite.
CREATE TABLE public.mailerlite_abandoned_cart_events (
  payment_attempt_id   UUID PRIMARY KEY REFERENCES public.payment_attempts(id) ON DELETE CASCADE,
  mailerlite_order_id  TEXT,
  recovery_token_id    UUID REFERENCES public.checkout_recovery_tokens(id) ON DELETE SET NULL,
  attempts             INT NOT NULL DEFAULT 0,
  last_error           TEXT,
  sent_at              TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.mailerlite_abandoned_cart_events IS 'Idempotencia del envío de carritos abandonados a MailerLite. sent_at poblado = ya enviado, no reenviar. attempts >= 5 = se agotaron los reintentos, no insistir. RLS deny-all: solo service_role.';

CREATE TRIGGER set_mailerlite_abandoned_cart_events_updated_at
BEFORE UPDATE ON public.mailerlite_abandoned_cart_events
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.mailerlite_abandoned_cart_events ENABLE ROW LEVEL SECURITY;

-- ------------------------------------------------------------
-- 4. list_abandoned_cart_attempts_for_mailerlite(p_after_hours, p_limit)
-- ------------------------------------------------------------
-- Devuelve los carritos abandonados que TODAVÍA no se enviaron a MailerLite.
-- Reproduce EXACTAMENTE la definición de "carrito abandonado" de
-- admin_list_customers (20260923000000): una fila por IDENTIDAD (profile_id
-- o email normalizado del checkout_payload), tomando su intento no
-- convertido más reciente, excluyendo a quien ya compró o pagó, y aplicando
-- la ventana p_after_hours sobre updated_at (último evento real del embudo).
-- 'stock_conflict' NO cuenta como abandonado (el pago ocurrió, requiere
-- revisión manual). Además excluye lo ya enviado / con reintentos agotados.
CREATE FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(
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
  ORDER BY lpi.updated_at ASC
  LIMIT GREATEST(p_limit, 0);
$$;

COMMENT ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) IS 'Carritos abandonados pendientes de enviar a MailerLite. Misma definición que admin_list_customers (una fila por identidad, intento no convertido más reciente, ventana sobre updated_at, sin compra ni pago, stock_conflict excluido) + excluye lo ya enviado / con reintentos agotados. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_abandoned_cart_attempts_for_mailerlite(INT, INT) TO service_role;

-- ------------------------------------------------------------
-- 5. consume_checkout_recovery_token(p_token_hash)
-- ------------------------------------------------------------
-- Valida el token del enlace "FINALIZAR PEDIDO" y devuelve el snapshot del
-- carrito. Atómico: marca used_at (la primera vez) en la misma llamada. NO
-- crea ningún pedido. status: 'valid' | 'invalid' | 'expired' | 'revoked'.
CREATE FUNCTION public.consume_checkout_recovery_token(p_token_hash TEXT)
RETURNS TABLE (
  status             TEXT,
  payment_attempt_id UUID,
  checkout_payload   JSONB
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.checkout_recovery_tokens%ROWTYPE;
BEGIN
  SELECT * INTO v_row
  FROM public.checkout_recovery_tokens
  WHERE token_hash = p_token_hash;

  IF NOT FOUND THEN
    RETURN QUERY SELECT 'invalid'::TEXT, NULL::UUID, NULL::JSONB;
    RETURN;
  END IF;

  IF v_row.revoked_at IS NOT NULL THEN
    RETURN QUERY SELECT 'revoked'::TEXT, NULL::UUID, NULL::JSONB;
    RETURN;
  END IF;

  IF v_row.expires_at < NOW() THEN
    RETURN QUERY SELECT 'expired'::TEXT, NULL::UUID, NULL::JSONB;
    RETURN;
  END IF;

  IF v_row.used_at IS NULL THEN
    UPDATE public.checkout_recovery_tokens
    SET used_at = NOW()
    WHERE id = v_row.id;
  END IF;

  RETURN QUERY
  SELECT 'valid'::TEXT, pa.id, pa.checkout_payload
  FROM public.payment_attempts pa
  WHERE pa.id = v_row.payment_attempt_id;
END;
$$;

COMMENT ON FUNCTION public.consume_checkout_recovery_token(TEXT) IS 'Valida el token de /carrito/recuperar/<token> y devuelve payment_attempts.checkout_payload (snapshot preciado). Marca used_at la primera vez. NO crea pedido. status: valid | invalid | expired | revoked. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.consume_checkout_recovery_token(TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.consume_checkout_recovery_token(TEXT) TO service_role;

COMMIT;
