-- ============================================================
-- Migration: admin_list_customers -> "Finalizaron compra sin cuenta",
--            "Carrito abandonado" y "Mostrar Todos"
-- ============================================================
-- Continúa 20260921000000 (UNION de categorías) y 20260922000000 (rol +
-- "Solo Admins"). Aditiva: DROP + CREATE de admin_list_customers porque la
-- firma cambia (parámetros nuevos). No edita nada ya aplicado.
--
-- ESQUEMA REAL AUDITADO (CHECK constraints vivos, no supuestos):
--   * orders.status         -> ('confirmed','packed','shipped','delivered','cancelled')
--                              (orders_status_check, 20260823000000; sin cambios posteriores)
--   * newsletter_subscribers.status -> ('pending','confirmed','unsubscribed')
--                              (20260819000000; sin cambios posteriores)
--   * payment_attempts.status -> ('pending','approved','declined','voided','error','stock_conflict')
--                              (payment_attempts_status_check, 20260906020000)
--   * payment_attempts.updated_at -> lo pone NOW() al INSERT (prepare_wompi_payment)
--     y el trigger set_payment_attempts_updated_at en CADA UPDATE. Los únicos
--     writers son prepare_wompi_payment (INSERT) y finalize_wompi_payment_attempt
--     (UPDATE por cada evento de Wompi, incluido PENDING). NINGÚN job de
--     fondo lo toca (release_expired_stock_reservations opera sobre
--     stock_reservations, no payment_attempts). -> updated_at = último
--     evento real del embudo de pago de ESE intento; usar
--     "updated_at < NOW() - ventana" no produce falsos positivos por
--     actualizaciones internas. Un evento PENDING tardío puede reiniciar la
--     ventana (falso NEGATIVO leve: la persona tarda más en aparecer como
--     abandonada), nunca un falso positivo.
--
-- FUENTE DE CADA FILTRO (rama de la UNION):
--   (A) p_include_auth_newsletter -> auth.users ⋈ profiles + suscripción confirmada
--   (B) p_include_authenticated   -> cualquier auth.users ⋈ profiles
--   (C) p_include_newsletter      -> newsletter_subscribers.status='confirmed'
--                                    (con o sin cuenta; identidad = email —
--                                    un confirmado cuyo email no es de ningún
--                                    auth.user se lista como contacto propio)
--   (D) p_include_admins          -> profiles.role = 'admin'
--   (E) p_include_purchased_no_account -> orders (status<>'cancelled') de
--       invitados (profile_id NULL) cuyo email NO es de un auth.user NI de
--       un suscriptor CONFIRMADO
--   (F) p_include_abandoned_cart  -> payment_attempts sin order_id, no
--       terminal-pagado, cuyo último evento es > p_abandoned_after_hours
--       horas, de una identidad que NUNCA compró ni pagó
--   (ALL) p_include_all           -> UNION de TODAS las fuentes crudas (G1..G6)
--
-- "COMPRA FINALIZADA" (definición técnica):
--   Una fila en `orders` con status <> 'cancelled'. En este sistema `orders`
--   solo se crea tras un pago aprobado (finalize_wompi_payment_attempt, solo
--   ante Wompi APPROVED) o, en pedidos históricos previos a Wompi, al
--   completarse el checkout (create_checkout_order). Un pago fallido/rechazado
--   NUNCA produce `orders` (queda en payment_attempts.status
--   declined/error/voided). 'cancelled' es el único estado que significa "la
--   compra se deshizo". NO se filtra por payment.status: los pedidos
--   históricos quedaron en payment.status='pending' de forma permanente y
--   excluirlos descartaría compradores reales. `status <> 'cancelled'` es
--   seguro contra el CHECK real (5 valores, ninguno "provisional").
--
-- "CARRITO ABANDONADO" (definición técnica):
--   El carrito es 100% client-side (localStorage) — no hay tabla de carrito.
--   El primer (y único) rastro server-side es `payment_attempts` (se crea al
--   pulsar "Pagar", con snapshot ya preciado en checkout_payload que SIEMPRE
--   trae customer_email). Una IDENTIDAD es "carrito abandonado" cuando:
--     - tiene >= 1 payment_attempts con order_id IS NULL y
--       status NOT IN ('approved','stock_conflict'),
--     - cuyo updated_at (último evento del embudo) es más viejo que
--       p_abandoned_after_hours horas (ventana configurable — el caller pasa
--       ABANDONED_CART_STALE_AFTER_HOURS; DEFAULT 24 = respaldo),
--     - y NO tiene ningún pedido no cancelado NI ningún intento
--       approved/stock_conflict (si compró o pagó alguna vez, deja de contar).
--   'stock_conflict' se excluye: Wompi cobró, la persona PAGÓ (requiere
--   revisión manual del dinero), no es un carrito abandonado.
--   Carrito activo (intento reciente, < ventana) -> no aparece en (F);
--   sí aparece en "Mostrar Todos" (G6, sin ventana).
--   No hay carritos anónimos sin email en esta capa.
--
-- IDENTIDAD / DEDUPLICACIÓN:
--   id estable = id (UUID) del usuario de Auth como texto cuando la persona
--   tiene cuenta; si no, el email normalizado (lower/trim).
--   * Un payment_attempts de un usuario autenticado se identifica por su
--     profile_id, no por email (auditoría #4.A).
--   * Un payment_attempts de invitado se identifica por email (#4.B).
--   * Si el email O el profile_id de un intento corresponde HOY a un usuario
--     de Auth, la identidad del carrito se consolida a ese usuario — así un
--     invitado que abandona y LUEGO se registra con ese email NO aparece
--     duplicado (#4.D). Cambiar el email de un usuario autenticado no rompe
--     la identidad: se basa en profile_id (#4 último punto).
--   * Igual para una compra hecha sin sesión (guest_purchasers): si ese email
--     hoy es de un usuario de Auth, su identidad se resuelve a ese usuario, de
--     modo que en "Mostrar Todos" el nombre/teléfono del pedido histórico
--     enriquecen su fila (dedup por campo, mejor valor NO NULL) sin generar
--     una segunda. En "Finalizaron compra sin cuenta" (E) sigue excluido.
--   * Una persona presente en Auth + Newsletter + Orders + payment_attempts
--     termina en UNA fila (#4.E).
--   Deduplicación FINAL: GROUP BY id + mejor valor NO NULL por campo
--   (nombre/teléfono/email/rol) prefiriendo la fila de menor source_group
--   (0 Auth, 1 Newsletter, 2 comprador invitado, 3 solo-carrito) y más
--   reciente; newsletter_subscribed = bool_or (suscrito si CUALQUIER fuente
--   confirma una suscripción confirmada). Así se conserva la representación
--   más completa aunque ningún origen tenga todos los campos.
--
-- "MOSTRAR TODOS" (p_include_all) — UNIVERSO COMPLETO:
--   G1 auth_customers   -> TODOS los usuarios de auth.users (cualquier rol,
--                          admins incluidos)
--   G3 guest_purchasers -> TODA compra sin sesión (orders.profile_id NULL);
--                          si ese email hoy es de un auth.user, los datos del
--                          pedido se consolidan en SU fila (no la duplican)
--   G5 newsletter_contacts -> TODO email en newsletter_subscribers en
--                          CUALQUIER estado (pending / confirmed /
--                          unsubscribed) que no sea un usuario de Auth. Son
--                          contactos: dieron su email. newsletter_subscribed
--                          refleja solo 'confirmed'. (Decisión de producto
--                          documentada: los 'unsubscribed' SÍ se listan como
--                          contacto — "todos sin excepción" — pero con
--                          newsletter_subscribed=false; revisar si se quisiera
--                          ocultarlos.)
--   G6 checkout_nonbuyers -> TODA identidad con un intento de pago no
--                          convertido (activo O abandonado), sin ventana.
--   No es "activar A..F": cada rama G recorre una FUENTE cruda. Si se agrega
--   una categoría/fuente futura, hay que sumarla también acá.
--
-- Seguridad: SECURITY DEFINER + SET search_path = public. auth.users y
-- payment_attempts (RLS deny-all) solo se tocan dentro de Postgres. REVOKE
-- ALL FROM PUBLIC + GRANT EXECUTE solo a service_role.
-- ============================================================

BEGIN;

-- La firma de este DROP es la de la función YA INSTALADA por 20260922000000
-- (7 args: p_search, +4 booleanos de categoría, p_limit, p_offset). NO es la
-- firma nueva de 11 args de abajo: si se cambiara a 11, el IF EXISTS no
-- encontraría nada, la función vieja de 7 args sobreviviría y quedarían DOS
-- admin_list_customers sobrecargadas (PostgREST: "function is not unique").
DROP FUNCTION IF EXISTS public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT);

CREATE FUNCTION public.admin_list_customers(
  p_search                        TEXT DEFAULT NULL,
  p_include_auth_newsletter       BOOLEAN DEFAULT FALSE,
  p_include_authenticated         BOOLEAN DEFAULT FALSE,
  p_include_newsletter            BOOLEAN DEFAULT FALSE,
  p_include_admins                BOOLEAN DEFAULT FALSE,
  p_include_purchased_no_account  BOOLEAN DEFAULT FALSE,
  p_include_abandoned_cart        BOOLEAN DEFAULT FALSE,
  p_include_all                   BOOLEAN DEFAULT FALSE,
  p_abandoned_after_hours         INT DEFAULT 24,
  p_limit                         INT DEFAULT 20,
  p_offset                        INT DEFAULT 0
)
RETURNS TABLE (
  id TEXT,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  role TEXT,
  newsletter_subscribed BOOLEAN,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH auth_customers AS (
    SELECT
      u.id AS profile_id,
      u.email,
      NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.second_name, p.last_name, p.second_last_name)), '') AS full_name,
      p.phone,
      p.role::TEXT AS role,
      u.created_at,
      EXISTS (
        SELECT 1 FROM public.newsletter_subscribers ns
        WHERE ns.status = 'confirmed'
          AND (ns.profile_id = u.id OR lower(ns.email) = lower(u.email))
      ) AS newsletter_subscribed
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE u.email IS NOT NULL
  ),
  newsletter_confirmed AS (
    SELECT lower(ns.email) AS email_key, ns.email, ns.name, ns.profile_id, ns.subscribed_at
    FROM public.newsletter_subscribers ns
    WHERE ns.status = 'confirmed'
  ),
  newsletter_only AS (
    -- Para (C): confirmados cuyo EMAIL no es el de ningún usuario de Auth.
    -- Identidad = email (la clave real de newsletter_subscribers, ver
    -- 20260819000000). Se deja de excluir por profile_id: una fila de
    -- suscripción cuyo profile_id apunta a un usuario pero cuyo email es de
    -- OTRA persona (ej. un admin que suscribió el correo de un tercero desde
    -- el modal) es un contacto propio y debe verse en (C), consistente con
    -- "Mostrar Todos". El caso normal (usuario que suscribe su PROPIO email
    -- estando logueado) sí se excluye acá porque su email coincide con el de
    -- su cuenta, y aparece por la rama auth_customers. No se toca
    -- auth_customers.newsletter_subscribed (match por profile_id O email,
    -- heredado de 20260920) — sigue igual.
    SELECT nc.email_key AS dedup_key, nc.name AS full_name, nc.email, nc.subscribed_at AS created_at
    FROM newsletter_confirmed nc
    WHERE NOT EXISTS (SELECT 1 FROM auth_customers ac WHERE lower(ac.email) = nc.email_key)
  ),
  newsletter_contacts AS (
    -- Para "Mostrar Todos" (G5): TODO email de newsletter_subscribers en
    -- CUALQUIER estado, una fila por email. newsletter_subscribed = hay al
    -- menos una fila 'confirmed' para ese email.
    SELECT
      lower(ns.email) AS email_key,
      min(ns.email) AS email,
      (array_agg(ns.name ORDER BY ns.subscribed_at DESC NULLS LAST) FILTER (WHERE ns.name IS NOT NULL))[1] AS full_name,
      bool_or(ns.status = 'confirmed') AS newsletter_subscribed,
      max(ns.subscribed_at) AS created_at
    FROM public.newsletter_subscribers ns
    WHERE NULLIF(TRIM(ns.email), '') IS NOT NULL
    GROUP BY lower(ns.email)
  ),
  completed_orders AS (
    -- "Compra finalizada": pedido no cancelado.
    SELECT
      o.profile_id,
      lower(o.customer_email) AS email_key,
      o.customer_email,
      o.customer_name,
      o.customer_phone,
      o.created_at
    FROM public.orders o
    WHERE o.status <> 'cancelled'
      AND NULLIF(TRIM(o.customer_email), '') IS NOT NULL
  ),
  guest_purchasers AS (
    -- Compras hechas SIN sesión (orders.profile_id NULL), identificadas por
    -- email. Una fila por email, con nombre/teléfono del pedido más reciente.
    -- NO se excluye aquí a quien HOY tiene cuenta: se resuelve la identidad
    -- (resolved_id = auth id si ese email es de un auth.user hoy, si no el
    -- email normalizado) para que en "Mostrar Todos" (G3) los datos del pedido
    -- histórico se consoliden en la MISMA fila del usuario, sin duplicarla. El
    -- filtro "Finalizaron compra sin cuenta" (E) vuelve a excluir a quien ya
    -- tiene cuenta usando resolved_profile_id IS NULL.
    SELECT DISTINCT ON (co.email_key)
      co.email_key AS dedup_key,
      ident.resolved_profile_id,
      COALESCE(ident.resolved_profile_id::TEXT, co.email_key) AS resolved_id,
      co.customer_name AS full_name,
      co.customer_email AS email,
      co.customer_phone AS phone,
      co.created_at
    FROM completed_orders co
    LEFT JOIN LATERAL (
      SELECT ac.profile_id AS resolved_profile_id
      FROM auth_customers ac
      WHERE lower(ac.email) = co.email_key
      LIMIT 1
    ) ident ON TRUE
    WHERE co.profile_id IS NULL
    ORDER BY co.email_key, co.created_at DESC
  ),
  checkout_open AS (
    -- Todo intento de pago que NUNCA se volvió compra (order_id NULL y
    -- estado no terminal-pagado). SIN ventana de tiempo — la aplica (F).
    -- Identidad consolidada a un usuario de Auth si el profile_id o el email
    -- del intento corresponde a uno HOY (así un invitado que luego se
    -- registra no aparece duplicado).
    SELECT
      COALESCE(acp.profile_id, ace.profile_id, pa.profile_id) AS resolved_profile_id,
      COALESCE(acp.profile_id::TEXT, ace.profile_id::TEXT, pa.profile_id::TEXT, ek.email_key) AS resolved_id,
      ek.email_key,
      NULLIF(TRIM(pa.checkout_payload->>'customer_email'), '') AS email,
      NULLIF(TRIM(pa.checkout_payload->>'customer_name'), '')  AS full_name,
      NULLIF(TRIM(pa.checkout_payload->>'customer_phone'), '') AS phone,
      pa.updated_at,
      pa.created_at
    FROM public.payment_attempts pa
    CROSS JOIN LATERAL (
      SELECT lower(NULLIF(TRIM(pa.checkout_payload->>'customer_email'), '')) AS email_key
    ) ek
    LEFT JOIN auth_customers acp ON acp.profile_id = pa.profile_id
    LEFT JOIN auth_customers ace ON ek.email_key IS NOT NULL AND lower(ace.email) = ek.email_key
    WHERE pa.order_id IS NULL
      AND pa.status NOT IN ('approved', 'stock_conflict')
      AND (pa.profile_id IS NOT NULL OR ek.email_key IS NOT NULL)
  ),
  checkout_nonbuyers AS (
    -- Una fila por identidad, del intento no convertido más reciente,
    -- excluyendo a quien SÍ compró o pagó alguna vez. SIN ventana.
    SELECT DISTINCT ON (co2.resolved_id)
      co2.resolved_id AS dedup_key,
      co2.resolved_profile_id,
      co2.email_key,
      co2.email,
      co2.full_name,
      co2.phone,
      co2.updated_at,
      co2.created_at
    FROM checkout_open co2
    WHERE NOT EXISTS (
        SELECT 1 FROM completed_orders co
        WHERE (co2.resolved_profile_id IS NOT NULL AND co.profile_id = co2.resolved_profile_id)
           OR (co2.email_key IS NOT NULL AND co.email_key = co2.email_key)
      )
      AND NOT EXISTS (
        SELECT 1 FROM public.payment_attempts pa2
        WHERE pa2.status IN ('approved', 'stock_conflict')
          AND ((co2.resolved_profile_id IS NOT NULL AND pa2.profile_id = co2.resolved_profile_id)
            OR (co2.email_key IS NOT NULL AND lower(NULLIF(TRIM(pa2.checkout_payload->>'customer_email'), '')) = co2.email_key))
      )
    ORDER BY co2.resolved_id, co2.updated_at DESC
  ),
  candidates AS (
    -- (A) Autenticados y suscritos al Newsletter
    SELECT ac.profile_id::TEXT AS id, ac.full_name, ac.email, ac.phone, ac.role,
           TRUE AS newsletter_subscribed, ac.created_at, 0 AS source_group
    FROM auth_customers ac
    WHERE p_include_auth_newsletter AND ac.newsletter_subscribed

    UNION ALL
    -- (B) Solo autenticados
    SELECT ac.profile_id::TEXT, ac.full_name, ac.email, ac.phone, ac.role,
           ac.newsletter_subscribed, ac.created_at, 0
    FROM auth_customers ac
    WHERE p_include_authenticated

    UNION ALL
    -- (C) Solo suscritos al Newsletter — con cuenta
    SELECT ac.profile_id::TEXT, ac.full_name, ac.email, ac.phone, ac.role,
           TRUE, ac.created_at, 0
    FROM auth_customers ac
    WHERE p_include_newsletter AND ac.newsletter_subscribed

    UNION ALL
    -- (C) Solo suscritos al Newsletter — sin cuenta
    SELECT nlo.dedup_key, nlo.full_name, nlo.email, NULL::TEXT, NULL::TEXT,
           TRUE, nlo.created_at, 1
    FROM newsletter_only nlo
    WHERE p_include_newsletter

    UNION ALL
    -- (D) Solo Admins
    SELECT ac.profile_id::TEXT, ac.full_name, ac.email, ac.phone, ac.role,
           ac.newsletter_subscribed, ac.created_at, 0
    FROM auth_customers ac
    WHERE p_include_admins AND ac.role = 'admin'

    UNION ALL
    -- (E) Finalizaron compra, pero NO autenticados NI suscritos al Newsletter
    SELECT gp.dedup_key, gp.full_name, gp.email, gp.phone, NULL::TEXT,
           FALSE, gp.created_at, 2
    FROM guest_purchasers gp
    WHERE p_include_purchased_no_account
      AND gp.resolved_profile_id IS NULL
      AND NOT EXISTS (SELECT 1 FROM newsletter_confirmed nc WHERE nc.email_key = gp.dedup_key)

    UNION ALL
    -- (F) Carrito abandonado — checkout_nonbuyers cuyo último intento es más
    --     viejo que la ventana. Con cuenta: datos de Auth; sin: snapshot.
    SELECT
      cnb.dedup_key,
      COALESCE(ac.full_name, cnb.full_name),
      COALESCE(ac.email, cnb.email),
      COALESCE(ac.phone, cnb.phone),
      ac.role,
      COALESCE(ac.newsletter_subscribed,
               EXISTS (SELECT 1 FROM newsletter_confirmed nc WHERE nc.email_key = cnb.email_key)),
      cnb.created_at,
      CASE WHEN cnb.resolved_profile_id IS NULL THEN 3 ELSE 0 END
    FROM checkout_nonbuyers cnb
    LEFT JOIN auth_customers ac ON ac.profile_id = cnb.resolved_profile_id
    WHERE p_include_abandoned_cart
      AND cnb.updated_at < NOW() - make_interval(hours => GREATEST(p_abandoned_after_hours, 0))

    UNION ALL
    -- (ALL/G1) Mostrar Todos — todos los autenticados
    SELECT ac.profile_id::TEXT, ac.full_name, ac.email, ac.phone, ac.role,
           ac.newsletter_subscribed, ac.created_at, 0
    FROM auth_customers ac
    WHERE p_include_all

    UNION ALL
    -- (ALL/G3) Mostrar Todos — todas las compras sin sesión (sin filtrar por
    -- Newsletter). id = resolved_id: si ese email es de un auth.user HOY, el
    -- nombre/teléfono del pedido se consolidan en su fila (dedup por campo,
    -- mejor valor NO NULL), sin generar una segunda.
    SELECT gp.resolved_id, gp.full_name, gp.email, gp.phone, NULL::TEXT,
           EXISTS (SELECT 1 FROM newsletter_confirmed nc WHERE nc.email_key = gp.dedup_key),
           gp.created_at, 2
    FROM guest_purchasers gp
    WHERE p_include_all

    UNION ALL
    -- (ALL/G5) Mostrar Todos — TODO contacto del Newsletter (cualquier
    -- estado) que no sea un usuario de Auth. Incluye pending y unsubscribed.
    SELECT nct.email_key, nct.full_name, nct.email, NULL::TEXT, NULL::TEXT,
           nct.newsletter_subscribed, nct.created_at, 1
    FROM newsletter_contacts nct
    WHERE p_include_all
      AND NOT EXISTS (SELECT 1 FROM auth_customers ac WHERE lower(ac.email) = nct.email_key)

    UNION ALL
    -- (ALL/G6) Mostrar Todos — TODA identidad con un intento de pago no
    -- convertido (activo o abandonado), SIN ventana.
    SELECT
      cnb.dedup_key,
      COALESCE(ac.full_name, cnb.full_name),
      COALESCE(ac.email, cnb.email),
      COALESCE(ac.phone, cnb.phone),
      ac.role,
      COALESCE(ac.newsletter_subscribed,
               EXISTS (SELECT 1 FROM newsletter_confirmed nc WHERE nc.email_key = cnb.email_key)),
      cnb.created_at,
      CASE WHEN cnb.resolved_profile_id IS NULL THEN 3 ELSE 0 END
    FROM checkout_nonbuyers cnb
    LEFT JOIN auth_customers ac ON ac.profile_id = cnb.resolved_profile_id
    WHERE p_include_all
  ),
  deduped AS (
    -- Dedup FINAL por identidad + mejor valor NO NULL por campo (no se
    -- descarta una fila entera: se compone la más completa).
    SELECT
      c.id,
      (array_agg(c.full_name ORDER BY (c.full_name IS NOT NULL) DESC, c.source_group ASC, c.created_at DESC))[1] AS full_name,
      (array_agg(c.email     ORDER BY (c.email IS NOT NULL) DESC, c.source_group ASC))[1] AS email,
      (array_agg(c.phone     ORDER BY (c.phone IS NOT NULL) DESC, c.source_group ASC, c.created_at DESC))[1] AS phone,
      (array_agg(c.role      ORDER BY (c.role IS NOT NULL) DESC))[1] AS role,
      bool_or(c.newsletter_subscribed) AS newsletter_subscribed,
      min(c.source_group) AS source_group,
      max(c.created_at) AS created_at
    FROM candidates c
    GROUP BY c.id
  )
  SELECT
    d.id, d.full_name, d.email, d.phone, d.role, d.newsletter_subscribed,
    count(*) OVER() AS total_count
  FROM deduped d
  WHERE
    p_search IS NULL OR TRIM(p_search) = ''
    OR d.full_name ILIKE '%' || p_search || '%'
    OR d.email ILIKE '%' || p_search || '%'
  ORDER BY d.source_group ASC, d.created_at DESC NULLS LAST, d.id
  LIMIT p_limit OFFSET p_offset;
$$;

COMMENT ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT, INT) IS
  'Admin -> Clientes: UNION deduplicada por identidad de categorias por checkbox. (A) auth+newsletter, (B) autenticados, (C) newsletter confirmado (con/sin cuenta), (D) role=admin, (E) compra finalizada (orders.status<>cancelled) de invitados no autenticados ni suscritos confirmados, (F) carrito abandonado (payment_attempts sin order_id, no approved/stock_conflict, ultimo evento > p_abandoned_after_hours h, identidad que nunca compro/pago), (ALL) p_include_all = universo completo: G1 todos los auth.users + G3 compradores invitados + G5 TODO contacto de newsletter_subscribers en cualquier estado (pending/confirmed/unsubscribed) sin cuenta + G6 toda identidad con intento de pago no convertido (sin ventana). Identidad = auth id si el email/profile_id resuelve a un auth.user, si no email normalizado (un invitado que luego se registra se consolida). Dedup final por campo (mejor valor no nulo). total_count = count(*) OVER() tras la busqueda. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT, INT) TO service_role;

COMMIT;
