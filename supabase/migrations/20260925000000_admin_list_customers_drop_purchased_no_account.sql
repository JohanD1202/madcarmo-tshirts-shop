-- ============================================================
-- Migration: admin_list_customers -> quitar la categoría
--            "Finalizaron compra, pero no son autenticados ni suscritos"
--            (p_include_purchased_no_account / rama E)
-- ============================================================
-- Se elimina ESA categoría del panel Admin -> Clientes. Cambio de firma
-- (11 -> 10 args), así que DROP + CREATE.
--
-- Qué se quita (exclusivo de este filtro):
--   * el parámetro p_include_purchased_no_account
--   * la rama (E) de la UNION (guest_purchasers sin cuenta ni suscripción)
--
-- Qué NO se toca (lógica compartida con "Mostrar Todos"):
--   * el CTE completed_orders  -> lo usa guest_purchasers y la exclusión de
--     checkout_nonbuyers
--   * el CTE guest_purchasers  -> lo usa la rama (ALL/G3) de "Mostrar Todos"
--   * todas las demás categorías (A, B, C, D, F) y "Mostrar Todos"
--
-- La firma del DROP es la de la función instalada por 20260923000000
-- (11 args). El resto del cuerpo es idéntico a esa migración salvo la rama
-- (E) y el parámetro removidos.
-- ============================================================

BEGIN;

DROP FUNCTION IF EXISTS public.admin_list_customers(
  TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT, INT
);

CREATE FUNCTION public.admin_list_customers(
  p_search                        TEXT DEFAULT NULL,
  p_include_auth_newsletter       BOOLEAN DEFAULT FALSE,
  p_include_authenticated         BOOLEAN DEFAULT FALSE,
  p_include_newsletter            BOOLEAN DEFAULT FALSE,
  p_include_admins                BOOLEAN DEFAULT FALSE,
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
    SELECT nc.email_key AS dedup_key, nc.name AS full_name, nc.email, nc.subscribed_at AS created_at
    FROM newsletter_confirmed nc
    WHERE NOT EXISTS (SELECT 1 FROM auth_customers ac WHERE lower(ac.email) = nc.email_key)
  ),
  newsletter_contacts AS (
    -- Para "Mostrar Todos" (G5): TODO email de newsletter_subscribers en
    -- CUALQUIER estado, una fila por email.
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
    -- "Compra finalizada": pedido no cancelado. Lo usan guest_purchasers y
    -- la exclusión de checkout_nonbuyers (identidad que ya compró).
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
    -- email. id resuelto al auth.user si ese email hoy tiene cuenta -> en
    -- "Mostrar Todos" (G3) los datos del pedido se consolidan en su fila.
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
    -- nombre/teléfono del pedido se consolidan en su fila, sin duplicarla.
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

COMMENT ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT, INT) IS
  'Admin -> Clientes: UNION deduplicada por identidad de categorias por checkbox. (A) auth+newsletter, (B) autenticados, (C) newsletter confirmado (con/sin cuenta), (D) role=admin, (F) carrito abandonado (payment_attempts sin order_id, no approved/stock_conflict, ultimo evento > p_abandoned_after_hours h, identidad que nunca compro/pago), (ALL) p_include_all = universo completo: G1 todos los auth.users + G3 compras sin sesion + G5 TODO contacto de newsletter_subscribers en cualquier estado sin cuenta + G6 toda identidad con intento de pago no convertido (sin ventana). Identidad = auth id si el email/profile_id resuelve a un auth.user, si no email normalizado. Dedup final por campo (mejor valor no nulo). total_count = count(*) OVER() tras la busqueda. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT, INT) TO service_role;

COMMIT;
