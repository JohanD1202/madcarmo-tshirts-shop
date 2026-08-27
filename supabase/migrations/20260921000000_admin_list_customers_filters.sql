-- ============================================================
-- Migration: admin_list_customers -> filtros por categorías (UNION)
-- ============================================================
-- Contexto / causa raíz que arregla:
--   La versión anterior (20260920000000_admin_list_customers.sql) tenía
--   como ÚNICA fuente:
--
--     FROM public.profiles p
--     JOIN auth.users u ON u.id = p.id
--     WHERE p.role = 'customer'
--
--   En la base real NO existe ninguna fila de profiles con role =
--   'customer' (los dos únicos usuarios registrados en auth.users están
--   promovidos a 'admin' — ver 20260821010000_promote_madcarmo_owner_to_admin.sql
--   y el perfil del desarrollador). Además, esa consulta ignora por
--   completo a los suscriptores del Newsletter que se registraron desde el
--   modal/Footer SIN iniciar sesión: nunca tienen fila en profiles. Por
--   ambas razones la RPC devolvía siempre 0 filas y Admin -> Clientes salía
--   vacío, aunque sí hay clientes reales (usuarios de Auth + suscriptores
--   confirmados sin cuenta).
--
--   Esta migración reescribe la RPC para que:
--     1. La fuente de los usuarios autenticados sea auth.users (NO
--        profiles.role) unida a profiles por id — un usuario de Auth
--        cuenta como cliente por el solo hecho de existir en Auth, con su
--        info adicional (nombre/teléfono) tomada de profiles cuando la hay.
--        Se deja de filtrar por role: el requisito nuevo es "tomar como
--        fuente los usuarios autenticados de Supabase Auth", sin excluir a
--        nadie por su rol.
--     2. El listado sea la UNION (con deduplicación) de una o varias
--        categorías inclusivas, elegidas por el admin con checkboxes.
--
--   Categorías con lógica real en esta migración:
--     (A) p_include_auth_newsletter -> usuario de Auth + profile + suscripción
--         confirmada (match por newsletter_subscribers.profile_id O por
--         email contra auth.users.email).
--     (B) p_include_authenticated   -> cualquier usuario de Auth + su profile.
--     (C) p_include_newsletter      -> newsletter_subscribers.status =
--         'confirmed'. NO se limita a autenticados: si el suscriptor
--         confirmado corresponde a un usuario de Auth (por profile_id o por
--         email) se muestra con los datos de ese usuario; si NO (modal/
--         Footer sin sesión) se muestra con lo disponible en
--         newsletter_subscribers (name, email; teléfono NULL).
--
--   Deduplicación: clave estable = id del profile cuando existe, si no el
--   email en minúsculas. Un mismo cliente que cae en varias categorías
--   aparece una sola vez. total_count = count(*) OVER() tras aplicar la
--   búsqueda, para paginar sin una segunda consulta (igual que antes).
--
--   Las categorías "Finalizaron compra pero no autenticados ni suscritos"
--   y "Carrito abandonado" NO se implementan aquí: no reciben parámetro en
--   la RPC. La capa de servicio las trata como "pendientes" y nunca llama a
--   esta función por ellas (requerirían tocar orders/cart, fuera de
--   alcance). Cuando se implementen, se añadirán como parámetros nuevos en
--   una migración incremental posterior.
--
-- Seguridad (sin cambios respecto a la versión anterior):
--   SECURITY DEFINER + SET search_path = public. auth.users solo se toca
--   dentro de Postgres. EXECUTE revocado a PUBLIC y otorgado únicamente a
--   service_role -> solo alcanzable server-side con createAdminClient();
--   nunca desde anon/authenticated ni desde el navegador. La autorización
--   de "quién puede pedir este listado" la sigue resolviendo el middleware
--   de /admin/* (proxy.ts), igual que el resto del panel.
--
--   No se edita la migración 20260920000000 ya aplicada: se hace DROP +
--   CREATE aquí porque la firma cambia (parámetros nuevos + tipo de `id`
--   de UUID a TEXT, porque los suscriptores sin cuenta se identifican por
--   email). Un CREATE OR REPLACE con firma distinta dejaría la versión
--   vieja como overload ejecutable.
-- ============================================================

BEGIN;

DROP FUNCTION IF EXISTS public.admin_list_customers(TEXT, BOOLEAN, INT, INT);

CREATE FUNCTION public.admin_list_customers(
  p_search                  TEXT DEFAULT NULL,
  p_include_auth_newsletter BOOLEAN DEFAULT FALSE,
  p_include_authenticated   BOOLEAN DEFAULT FALSE,
  p_include_newsletter      BOOLEAN DEFAULT FALSE,
  p_limit                   INT DEFAULT 20,
  p_offset                  INT DEFAULT 0
)
RETURNS TABLE (
  -- Identidad estable de cada fila del listado: el id (UUID) del profile
  -- como texto cuando el cliente tiene cuenta, o el email en minúsculas
  -- cuando es un suscriptor del Newsletter sin cuenta. Sirve de clave de
  -- deduplicación y de React key en la tabla.
  id TEXT,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  newsletter_subscribed BOOLEAN,
  total_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  WITH auth_customers AS (
    -- Fuente de los autenticados: auth.users (NO profiles.role), unida a
    -- profiles por id para el nombre/teléfono. LEFT JOIN por robustez —
    -- handle_new_user siempre crea la fila de profiles, pero si faltara,
    -- el usuario de Auth debe seguir contando como cliente.
    SELECT
      u.id AS profile_id,
      u.email,
      NULLIF(
        TRIM(CONCAT_WS(' ', p.first_name, p.second_name, p.last_name, p.second_last_name)),
        ''
      ) AS full_name,
      p.phone,
      u.created_at,
      EXISTS (
        SELECT 1
        FROM public.newsletter_subscribers ns
        WHERE ns.status = 'confirmed'
          AND (ns.profile_id = u.id OR lower(ns.email) = lower(u.email))
      ) AS newsletter_subscribed
    FROM auth.users u
    LEFT JOIN public.profiles p ON p.id = u.id
    WHERE u.email IS NOT NULL
  ),
  newsletter_only AS (
    -- Suscriptores confirmados que NO son ningún usuario de Auth (ni por
    -- profile_id ni por email) -> existen solo en newsletter_subscribers.
    SELECT
      lower(ns.email) AS dedup_key,
      ns.name         AS full_name,
      ns.email        AS email,
      NULL::TEXT      AS phone,
      ns.subscribed_at AS created_at
    FROM public.newsletter_subscribers ns
    WHERE ns.status = 'confirmed'
      AND NOT EXISTS (
        SELECT 1 FROM auth_customers ac
        WHERE ac.profile_id = ns.profile_id
           OR lower(ac.email) = lower(ns.email)
      )
  ),
  candidates AS (
    -- (A) Autenticados y suscritos al Newsletter
    SELECT
      ac.profile_id::TEXT AS id,
      ac.full_name, ac.email, ac.phone,
      TRUE AS newsletter_subscribed,
      ac.created_at,
      0 AS source_group
    FROM auth_customers ac
    WHERE p_include_auth_newsletter AND ac.newsletter_subscribed

    UNION ALL

    -- (B) Solo autenticados
    SELECT
      ac.profile_id::TEXT,
      ac.full_name, ac.email, ac.phone,
      ac.newsletter_subscribed,
      ac.created_at,
      0
    FROM auth_customers ac
    WHERE p_include_authenticated

    UNION ALL

    -- (C) Solo suscritos al Newsletter — parte con cuenta de Auth
    SELECT
      ac.profile_id::TEXT,
      ac.full_name, ac.email, ac.phone,
      TRUE,
      ac.created_at,
      0
    FROM auth_customers ac
    WHERE p_include_newsletter AND ac.newsletter_subscribed

    UNION ALL

    -- (C) Solo suscritos al Newsletter — parte SIN cuenta (modal/Footer)
    SELECT
      nlo.dedup_key,
      nlo.full_name, nlo.email, nlo.phone,
      TRUE,
      nlo.created_at,
      1
    FROM newsletter_only nlo
    WHERE p_include_newsletter
  ),
  deduped AS (
    -- Un cliente que cae en varias categorías -> una sola fila. Se conserva
    -- la representación "más completa" (con suscripción / con cuenta).
    SELECT DISTINCT ON (c.id)
      c.id,
      c.full_name,
      c.email,
      c.phone,
      c.newsletter_subscribed,
      c.created_at,
      c.source_group
    FROM candidates c
    ORDER BY c.id, c.newsletter_subscribed DESC, c.source_group ASC, c.created_at DESC
  )
  SELECT
    d.id,
    d.full_name,
    d.email,
    d.phone,
    d.newsletter_subscribed,
    count(*) OVER() AS total_count
  FROM deduped d
  WHERE
    p_search IS NULL OR TRIM(p_search) = ''
    OR d.full_name ILIKE '%' || p_search || '%'
    OR d.email ILIKE '%' || p_search || '%'
  ORDER BY d.source_group ASC, d.created_at DESC NULLS LAST, d.id
  LIMIT p_limit OFFSET p_offset;
$$;

COMMENT ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT) IS
  'Listado paginado/buscable de Admin -> Clientes como UNION deduplicada de categorías inclusivas elegidas por checkbox: (A) p_include_auth_newsletter = usuario de auth.users + profile + suscripcion confirmada; (B) p_include_authenticated = cualquier usuario de auth.users + su profile (sin filtrar por role); (C) p_include_newsletter = newsletter_subscribers.status = confirmed, incluyendo suscriptores sin cuenta (se muestran con name/email de esa tabla, telefono NULL). Dedup por profile id, o por lower(email) cuando no hay cuenta. El correo de los autenticados sale de auth.users (no accesible via PostgREST). total_count = count(*) OVER() tras la busqueda. SECURITY DEFINER, EXECUTE solo para service_role: unicamente alcanzable server-side con la service_role key.';

REVOKE ALL ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT) TO service_role;

COMMIT;
