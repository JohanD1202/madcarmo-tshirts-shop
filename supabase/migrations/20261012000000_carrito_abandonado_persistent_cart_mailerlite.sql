-- ============================================================
-- Migration: "Carrito Abandonado" sobre el carrito persistente + cierre
--            de órdenes MailerLite tras una compra ("Pago Abandonado" y
--            "Carrito Abandonado")
-- ============================================================
-- Contexto (auditado):
--   MailerLite tiene HOY 3 automatizaciones activas en la tienda e-commerce
--   98157 "Madcarmo":
--     * Newsletter        -> trigger subscriber_joins_group (NO se toca)
--     * Carrito Abandonado -> trigger `abandoned_cart`,     ventana 1 h
--     * Pago Abandonado    -> trigger `abandoned_checkout`, ventana 1 h
--
--   El discriminador entre las dos automatizaciones de abandono es el campo
--   `stage` del order de la E-commerce API (verificado contra la API real —
--   la doc no lo documenta): stage='checkout' => `abandoned_checkout` =>
--   **Pago Abandonado**;  stage='cart' => `abandoned_cart` => **Carrito
--   Abandonado**. `checkout_url` NO discrimina: es solo el destino del botón
--   "FINALIZAR PEDIDO" (que el bloque de correo genera automáticamente) y se
--   fija en AMBOS pipelines.
--
--   El pipeline que ya existía (20260924000000 + 20260924000100 +
--   lib/services/abandoned_cart_mailerlite_service.ts) se apoya en
--   `payment_attempts` — una fila que SOLO nace al pulsar "Pagar" — y ahora
--   envía el order con stage='checkout' => **Pago Abandonado**. NO cambia de
--   tabla ni de forma; solo se le ajusta la ventana (24 h -> 1 h) y el stage
--   desde el código.
--
--   Faltaba el pipeline de **Carrito Abandonado** de verdad: sobre el carrito
--   PERSISTENTE server-side (public.carts / public.cart_items, Fase 2) de un
--   usuario AUTENTICADO que agregó productos y no avanzó. Se envía como un
--   order `pending` con stage='cart' y checkout_url=<sitio>/carrito =>
--   dispara `abandoned_cart` => alimenta **Carrito Abandonado**.
--
--   Además, cuando el cliente termina comprando, la orden `pending` que se
--   creó en MailerLite para el correo de recuperación debe cerrarse
--   (status = 'complete') para que MailerLite CANCELE la automatización de
--   abandono ya disparada y el correo no salga. Eso aplica a AMBOS pipelines.
--
-- ESTA MIGRACIÓN ES ADITIVA. NO toca:
--   payment_attempts, orders, order_items, stock_reservations, el flujo de
--   Wompi (prepare/finalize/webhook), el newsletter, ni las RPCs de carrito
--   (cart_get / cart_add_item / …). Solo agrega 1 tabla, 2 funciones
--   SECURITY DEFINER y 1 columna nullable a una tabla de tracking existente.
--
-- ESQUEMA REAL AUDITADO:
--   * public.carts (20260926000000 + 20260927000000): id, profile_id,
--     guest_token_hash, status IN ('active','converted','abandoned','merged'),
--     last_activity_at (lo bumpean SOLO las RPCs de mutación del carrito),
--     created_at, updated_at.
--   * public.cart_items: cart_id, product_type, product_id, variant_id, size,
--     quantity.
--   * public.profiles: first_name, second_name, last_name, second_last_name,
--     phone  (el email NO vive acá — vive en auth.users, igual que en
--     admin_list_customers de 20260920000000).
--   * public.orders: profile_id (NOT NULL), customer_email, status IN
--     ('pending','confirmed','shipped','delivered','cancelled').
--   * public.payment_attempts: profile_id, status IN
--     ('pending','approved','declined','voided','error','stock_conflict'),
--     order_id (poblado solo al aprobar), updated_at, checkout_payload.
--   * public.mailerlite_abandoned_cart_events (20260924000000): tracking del
--     pipeline de payment_attempts (Pago Abandonado). PK payment_attempt_id.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. mailerlite_abandoned_cart_sends — idempotencia del pipeline "Carrito
--    Abandonado" (sobre public.carts)
-- ------------------------------------------------------------
-- Una fila por carrito persistente enviado (o intentado). Espejo de
-- mailerlite_abandoned_cart_events pero con PK = cart_id.
--
-- REENVÍO CONTROLADO: `activity_at_send` guarda el carts.last_activity_at
-- que tenía el carrito cuando se envió. Un carrito solo se vuelve a enviar
-- si el cliente REALMENTE lo modificó después (last_activity_at avanzó por
-- encima de activity_at_send) y volvió a quedar inactivo — así un carrito
-- vivo por meses puede generar un recordatorio nuevo cada vez que se
-- abandona de verdad, pero nunca dos por el mismo abandono. `attempts` >= 5
-- corta los reintentos ante fallos repetidos de MailerLite.
CREATE TABLE public.mailerlite_abandoned_cart_sends (
  cart_id             UUID PRIMARY KEY REFERENCES public.carts(id) ON DELETE CASCADE,
  mailerlite_order_id TEXT,
  attempts            INT NOT NULL DEFAULT 0,
  last_error          TEXT,
  -- Snapshot de carts.last_activity_at en el momento del envío. NULL hasta
  -- el primer envío con éxito.
  activity_at_send    TIMESTAMPTZ,
  sent_at             TIMESTAMPTZ,
  -- Momento en que la orden `pending` de MailerLite se cerró (status =
  -- 'complete') porque el cliente terminó comprando. NULL = sigue abierta.
  settled_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.mailerlite_abandoned_cart_sends IS 'Idempotencia del pipeline "Carrito Abandonado" -> MailerLite (sobre public.carts de usuarios autenticados). sent_at + activity_at_send definen el ciclo de abandono ya notificado: se reenvía solo si carts.last_activity_at avanzó por encima de activity_at_send. attempts >= 5 corta reintentos. settled_at = la orden pending de MailerLite se cerró tras la compra. RLS deny-all: solo service_role.';
COMMENT ON COLUMN public.mailerlite_abandoned_cart_sends.activity_at_send IS 'carts.last_activity_at en el momento del último envío. Un carrito se re-notifica solo cuando su last_activity_at supera este valor (el cliente lo modificó de verdad tras el recordatorio anterior).';

CREATE TRIGGER set_mailerlite_abandoned_cart_sends_updated_at
BEFORE UPDATE ON public.mailerlite_abandoned_cart_sends
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.mailerlite_abandoned_cart_sends ENABLE ROW LEVEL SECURITY;
-- Sin policies: igual que mailerlite_abandoned_cart_events / payment_attempts.
-- RLS habilitada + cero policies = nadie vía PostgREST; service_role sí.

-- ------------------------------------------------------------
-- 2. settled_at en mailerlite_abandoned_cart_events (pipeline "Pago
--    Abandonado", ya existente)
-- ------------------------------------------------------------
-- Mismo propósito que en la tabla nueva: marca que la orden `pending` de
-- MailerLite creada para ese payment_attempt ya se cerró tras la compra.
ALTER TABLE public.mailerlite_abandoned_cart_events
  ADD COLUMN IF NOT EXISTS settled_at TIMESTAMPTZ;

COMMENT ON COLUMN public.mailerlite_abandoned_cart_events.settled_at IS 'Momento en que la orden pending de MailerLite se cerró (status=complete) porque la identidad terminó comprando -> MailerLite cancela la automatización de abandono. NULL = sigue abierta.';

-- ------------------------------------------------------------
-- 3. list_abandoned_carts_for_mailerlite(p_after_minutes, p_limit)
-- ------------------------------------------------------------
-- Carritos PERSISTENTES abandonados de usuarios AUTENTICADOS pendientes de
-- enviar a MailerLite como "Carrito Abandonado". Una fila por carrito
-- `active` cuyo last_activity_at es más viejo que la ventana, con al menos
-- un item, con email conocido (auth.users), que NO compró, NO pagó y NO
-- avanzó a checkout después de su última edición del carrito (ese caso lo
-- cubre "Pago Abandonado", no este pipeline). Excluye lo ya enviado para el
-- ciclo de abandono vigente y lo que agotó reintentos.
--
-- SOLO autenticados: un carrito de invitado (guest_token_hash) no tiene
-- email seguro asociado — queda fuera por diseño, igual que en
-- lib/constants/abandoned_cart.ts.
CREATE FUNCTION public.list_abandoned_carts_for_mailerlite(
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
  ORDER BY c.last_activity_at ASC
  LIMIT GREATEST(p_limit, 0);
$$;

COMMENT ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) IS 'Carritos persistentes (public.carts) abandonados de usuarios autenticados pendientes de enviar a MailerLite como "Carrito Abandonado". Ventana sobre last_activity_at; excluye compra/pago, checkout ya iniciado (eso es "Pago Abandonado"), y lo ya enviado para el ciclo vigente. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_abandoned_carts_for_mailerlite(INT, INT) TO service_role;

-- ------------------------------------------------------------
-- 4. list_mailerlite_orders_to_settle(p_limit)
-- ------------------------------------------------------------
-- Órdenes `pending` que Madcarmo creó en MailerLite (para el correo de
-- recuperación) y que YA deben cerrarse porque la identidad terminó
-- comprando. Cubre AMBOS pipelines:
--   * source='payment' -> mailerlite_abandoned_cart_events (Pago Abandonado)
--   * source='cart'    -> mailerlite_abandoned_cart_sends  (Carrito Abandonado)
-- El servicio hace PUT status='complete' en MailerLite (que cancela la
-- automatización de abandono ya disparada) y marca settled_at.
CREATE FUNCTION public.list_mailerlite_orders_to_settle(p_limit INT DEFAULT 100)
RETURNS TABLE (
  source              TEXT,
  ref_id              UUID,
  mailerlite_order_id TEXT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT 'payment'::TEXT, e.payment_attempt_id, e.mailerlite_order_id
  FROM public.mailerlite_abandoned_cart_events e
  JOIN public.payment_attempts pa ON pa.id = e.payment_attempt_id
  WHERE e.sent_at IS NOT NULL
    AND e.settled_at IS NULL
    AND e.mailerlite_order_id IS NOT NULL
    AND (
      pa.status IN ('approved', 'stock_conflict')
      OR EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.status <> 'cancelled'
          AND (
            (pa.profile_id IS NOT NULL AND o.profile_id = pa.profile_id)
            OR lower(o.customer_email) = lower(NULLIF(TRIM(pa.checkout_payload->>'customer_email'), ''))
          )
      )
    )

  UNION ALL

  SELECT 'cart'::TEXT, s.cart_id, s.mailerlite_order_id
  FROM public.mailerlite_abandoned_cart_sends s
  JOIN public.carts c ON c.id = s.cart_id
  WHERE s.sent_at IS NOT NULL
    AND s.settled_at IS NULL
    AND s.mailerlite_order_id IS NOT NULL
    AND c.profile_id IS NOT NULL
    AND (
      EXISTS (
        SELECT 1 FROM public.orders o
        WHERE o.profile_id = c.profile_id
          AND o.status <> 'cancelled'
      )
      OR EXISTS (
        SELECT 1 FROM public.payment_attempts pa3
        WHERE pa3.profile_id = c.profile_id
          AND pa3.status IN ('approved', 'stock_conflict')
      )
    )

  LIMIT GREATEST(p_limit, 0);
$$;

COMMENT ON FUNCTION public.list_mailerlite_orders_to_settle(INT) IS 'Órdenes pending creadas en MailerLite (correo de recuperación) cuya identidad ya compró/pagó y que deben cerrarse con status=complete para que MailerLite cancele la automatización de abandono. Cubre los dos pipelines (source: payment | cart). SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.list_mailerlite_orders_to_settle(INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.list_mailerlite_orders_to_settle(INT) TO service_role;

COMMIT;
