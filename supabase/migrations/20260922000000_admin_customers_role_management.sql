-- ============================================================
-- Migration: Admin -> Clientes — filtro "Solo Admins" + cambio de rol
-- ============================================================
-- Audita y reutiliza la arquitectura ya existente:
--   * admin_list_customers (20260921000000): RPC SECURITY DEFINER, UNION
--     deduplicada de categorías inclusivas, EXECUTE solo a service_role.
--   * profiles.role: únicos valores 'customer' (lo pone el trigger
--     handle_new_user en cada registro) y 'admin'. is_admin() lo lee y de
--     ahí dependen ~72 policies RLS + proxy.ts + requireAdmin().
--   * Trigger prevent_role_escalation -> prevent_unauthorized_role_change():
--     bloquea CUALQUIER cambio de profiles.role salvo que quien lo hace ya
--     sea admin (is_admin() sobre auth.uid()). Documentado en
--     20260821010000: "ni siquiera vía service_role key ... puede saltarse
--     esto" — esa migración tuvo que DISABLE TRIGGER para promover al dueño.
--
-- Este archivo hace 3 cosas, todas aditivas (no edita migraciones
-- aplicadas):
--
--   1. admin_list_customers -> nuevo parámetro p_include_admins y nueva
--      columna `role` en el resultado. "Solo Admins" = profiles.role =
--      'admin' (independiente del Newsletter). El resto de categorías y la
--      deduplicación por id/email no cambian.
--
--   2. prevent_unauthorized_role_change() -> se le añade UNA vía autorizada
--      más: además de is_admin(), permite el cambio cuando la GUC
--      transaccional `madcarmo.role_change` vale 'on'. Esa GUC SOLO la
--      puede poner admin_set_user_role (abajo), con SET LOCAL, y esa
--      función tiene EXECUTE restringido a service_role. Un cliente
--      anon/authenticated NO puede ejecutar SET de GUCs personalizadas vía
--      PostgREST ni llamar a esa función, así que la protección contra
--      auto-escalada desde el navegador queda intacta. No se toca el
--      trigger en sí (sigue apuntando a esta función por nombre).
--
--   3. admin_set_user_role(p_actor_id, p_target_id, p_new_role) -> RPC
--      SECURITY DEFINER, EXECUTE solo a service_role. Único punto por el
--      que el servidor cambia un rol. Valida todo en la base (defensa en
--      profundidad, aunque la Server Action ya valide):
--        - p_actor_id es un profile con role = 'admin' AHORA -> 'unauthorized'
--        - rol destino ∈ ('admin','customer')            -> 'invalid_role'
--        - el usuario objetivo existe en profiles         -> 'not_found'
--        - ya tiene ese rol                               -> 'noop'
--        - admin -> customer sobre uno mismo              -> 'self_demotion'
--        - admin -> customer siendo el último admin       -> 'last_admin'
--        - en otro caso                                   -> 'updated'
--      SOLO modifica profiles.role (una sola sentencia UPDATE de esa
--      columna) — nunca email, teléfono, datos personales, newsletter,
--      pedidos, favoritos ni nada más, y nunca toca auth.users.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. admin_list_customers: + p_include_admins, + columna role
-- ------------------------------------------------------------
-- La firma cambia (parámetro nuevo) -> DROP + CREATE, mismo criterio que
-- 20260921000000. Un CREATE OR REPLACE con firma distinta dejaría la
-- versión de 6 parámetros como overload ejecutable.
DROP FUNCTION IF EXISTS public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT);

CREATE FUNCTION public.admin_list_customers(
  p_search                  TEXT DEFAULT NULL,
  p_include_auth_newsletter BOOLEAN DEFAULT FALSE,
  p_include_authenticated   BOOLEAN DEFAULT FALSE,
  p_include_newsletter      BOOLEAN DEFAULT FALSE,
  p_include_admins          BOOLEAN DEFAULT FALSE,
  p_limit                   INT DEFAULT 20,
  p_offset                  INT DEFAULT 0
)
RETURNS TABLE (
  -- Identidad estable de cada fila: id (UUID) del profile como texto para
  -- usuarios con cuenta, o email en minúsculas para suscriptores sin
  -- cuenta. Clave de deduplicación y React key.
  id TEXT,
  full_name TEXT,
  email TEXT,
  phone TEXT,
  -- profiles.role del usuario autenticado; NULL para filas que no son un
  -- usuario de Auth (suscriptor del Newsletter sin cuenta).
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
    -- Fuente de los autenticados: auth.users (NO profiles.role), unida a
    -- profiles por id para nombre/teléfono/rol. LEFT JOIN por robustez.
    SELECT
      u.id AS profile_id,
      u.email,
      NULLIF(
        TRIM(CONCAT_WS(' ', p.first_name, p.second_name, p.last_name, p.second_last_name)),
        ''
      ) AS full_name,
      p.phone,
      -- ::text por si profiles.role fuese un enum en algún entorno — el
      -- resultado de la RPC siempre expone role como TEXT.
      p.role::TEXT AS role,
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
    -- Suscriptores confirmados que NO son ningún usuario de Auth.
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
      ac.full_name, ac.email, ac.phone, ac.role,
      TRUE AS newsletter_subscribed,
      ac.created_at,
      0 AS source_group
    FROM auth_customers ac
    WHERE p_include_auth_newsletter AND ac.newsletter_subscribed

    UNION ALL

    -- (B) Solo autenticados
    SELECT
      ac.profile_id::TEXT,
      ac.full_name, ac.email, ac.phone, ac.role,
      ac.newsletter_subscribed,
      ac.created_at,
      0
    FROM auth_customers ac
    WHERE p_include_authenticated

    UNION ALL

    -- (C) Solo suscritos al Newsletter — parte con cuenta de Auth
    SELECT
      ac.profile_id::TEXT,
      ac.full_name, ac.email, ac.phone, ac.role,
      TRUE,
      ac.created_at,
      0
    FROM auth_customers ac
    WHERE p_include_newsletter AND ac.newsletter_subscribed

    UNION ALL

    -- (C) Solo suscritos al Newsletter — parte SIN cuenta (modal/Footer)
    SELECT
      nlo.dedup_key,
      nlo.full_name, nlo.email, nlo.phone, NULL::TEXT,
      TRUE,
      nlo.created_at,
      1
    FROM newsletter_only nlo
    WHERE p_include_newsletter

    UNION ALL

    -- (D) Solo Admins -> profiles.role = 'admin' (estén o no suscritos)
    SELECT
      ac.profile_id::TEXT,
      ac.full_name, ac.email, ac.phone, ac.role,
      ac.newsletter_subscribed,
      ac.created_at,
      0
    FROM auth_customers ac
    WHERE p_include_admins AND ac.role = 'admin'
  ),
  deduped AS (
    -- Un cliente en varias categorías -> una sola fila (con la
    -- representación más completa).
    SELECT DISTINCT ON (c.id)
      c.id,
      c.full_name,
      c.email,
      c.phone,
      c.role,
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
    d.role,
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

COMMENT ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT) IS
  'Listado de Admin -> Clientes: UNION deduplicada de categorias elegidas por checkbox. (A) p_include_auth_newsletter, (B) p_include_authenticated, (C) p_include_newsletter (incluye suscriptores sin cuenta), (D) p_include_admins = profiles.role = admin (independiente del Newsletter). Devuelve tambien role (NULL para suscriptores sin cuenta). Dedup por profile id o lower(email). total_count = count(*) OVER() tras la busqueda. SECURITY DEFINER, EXECUTE solo service_role.';

REVOKE ALL ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_customers(TEXT, BOOLEAN, BOOLEAN, BOOLEAN, BOOLEAN, INT, INT) TO service_role;

-- ------------------------------------------------------------
-- 2. prevent_unauthorized_role_change(): + vía autorizada por GUC
-- ------------------------------------------------------------
-- Igual que la versión de 20260706000001 salvo la condición extra
-- `current_setting('madcarmo.role_change', true) IS DISTINCT FROM 'on'`:
--   - GUC sin definir  -> current_setting(..., true) = NULL -> IS DISTINCT
--     FROM 'on' = TRUE -> el bloqueo sigue aplicando (comportamiento
--     actual para authenticated no-admin desde el navegador).
--   - GUC = 'on'        -> IS DISTINCT FROM 'on' = FALSE -> se permite el
--     cambio (solo la puede poner admin_set_user_role vía SET LOCAL).
-- Un admin con sesión propia sigue pasando por is_admin() como hasta ahora.
CREATE OR REPLACE FUNCTION public.prevent_unauthorized_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN

  IF NEW.role IS DISTINCT FROM OLD.role
     AND NOT public.is_admin()
     AND current_setting('madcarmo.role_change', true) IS DISTINCT FROM 'on' THEN
    RAISE EXCEPTION 'Only an admin can change role';
  END IF;

  RETURN NEW;

END;
$$;

COMMENT ON FUNCTION public.prevent_unauthorized_role_change IS 'Trigger BEFORE UPDATE en profiles: bloquea cambios de role salvo que quien lo haga sea admin (is_admin()) o que la GUC transaccional madcarmo.role_change valga on (solo la pone admin_set_user_role, restringida a service_role). Impide la auto-escalada de roles desde el navegador.';

-- ------------------------------------------------------------
-- 3. admin_set_user_role(): unico camino server-side para cambiar el rol
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.admin_set_user_role(
  p_actor_id  UUID,
  p_target_id UUID,
  p_new_role  TEXT
)
RETURNS TABLE (status TEXT, new_role TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_actor_role  TEXT;
  v_current     TEXT;
  v_admin_count INT;
BEGIN
  -- El actor (quien pide el cambio) debe ser AHORA MISMO un admin real.
  -- La Server Action ya corre requireAdmin(), pero la RPC lo revalida por
  -- su cuenta contra profiles: si p_actor_id no existe en profiles o su
  -- role no es 'admin', se devuelve 'unauthorized' y NO se toca ningún rol.
  -- Va primero que cualquier otra validación: un no-admin no debe obtener
  -- ni siquiera información sobre el objetivo o el payload.
  SELECT role INTO v_actor_role FROM public.profiles WHERE id = p_actor_id;
  IF v_actor_role IS DISTINCT FROM 'admin' THEN
    RETURN QUERY SELECT 'unauthorized'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF p_new_role NOT IN ('admin', 'customer') THEN
    RETURN QUERY SELECT 'invalid_role'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  SELECT role INTO v_current FROM public.profiles WHERE id = p_target_id;
  IF NOT FOUND THEN
    RETURN QUERY SELECT 'not_found'::TEXT, NULL::TEXT;
    RETURN;
  END IF;

  IF v_current = p_new_role THEN
    RETURN QUERY SELECT 'noop'::TEXT, v_current;
    RETURN;
  END IF;

  IF v_current = 'admin' AND p_new_role = 'customer' THEN
    -- Auto-degradación: un admin no puede quitarse el rol a sí mismo desde
    -- esta interfaz (item de seguridad — se revalida también server-side).
    IF p_actor_id = p_target_id THEN
      RETURN QUERY SELECT 'self_demotion'::TEXT, v_current;
      RETURN;
    END IF;

    -- Último admin: nunca dejar el sistema sin ningún administrador.
    SELECT count(*) INTO v_admin_count FROM public.profiles WHERE role = 'admin';
    IF v_admin_count <= 1 THEN
      RETURN QUERY SELECT 'last_admin'::TEXT, v_current;
      RETURN;
    END IF;
  END IF;

  -- Autoriza el cambio ante prevent_unauthorized_role_change SOLO para esta
  -- transacción (PostgREST corre cada RPC en su propia transacción; el
  -- tercer argumento `true` = SET LOCAL).
  PERFORM set_config('madcarmo.role_change', 'on', true);

  UPDATE public.profiles SET role = p_new_role WHERE id = p_target_id;

  PERFORM set_config('madcarmo.role_change', 'off', true);

  RETURN QUERY SELECT 'updated'::TEXT, p_new_role;
END;
$$;

COMMENT ON FUNCTION public.admin_set_user_role(UUID, UUID, TEXT) IS 'Unico camino server-side para cambiar profiles.role. Valida en la base: p_actor_id es actualmente un profile con role = admin (si no -> unauthorized, sin cambiar nada), rol destino valido, usuario objetivo existe, no-op, no auto-degradacion (p_actor_id = p_target_id), no degradar al ultimo admin. Solo hace UPDATE de profiles.role — nada mas. SECURITY DEFINER, EXECUTE solo service_role. Devuelve status: unauthorized | invalid_role | not_found | noop | self_demotion | last_admin | updated.';

REVOKE ALL ON FUNCTION public.admin_set_user_role(UUID, UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_user_role(UUID, UUID, TEXT) TO service_role;

COMMIT;
