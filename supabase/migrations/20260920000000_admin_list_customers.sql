-- ============================================================
-- Migration: RPC admin_list_customers (Admin -> Clientes)
-- ============================================================
-- Contexto:
--   Nueva sección Admin -> Clientes: listado paginado/buscable de usuarios
--   registrados (profiles.role = 'customer') con nombre completo, correo,
--   teléfono y si están suscritos al Newsletter.
--
--   El correo NO vive en profiles (solo id/role/address/phone/nombres/
--   documento — ver PersonalDataSection.tsx) sino en auth.users, fuera del
--   schema que PostgREST expone incluso con la service_role key. Mismo
--   problema y misma solución que get_admin_emails() en
--   20260806000000_order_email_notifications.sql: una función SECURITY
--   DEFINER que hace el join dentro de Postgres, con EXECUTE otorgado
--   únicamente a service_role (nunca a anon/authenticated) — así que esta
--   RPC solo es alcanzable desde código de servidor con createAdminClient(),
--   nunca desde el cliente de sesión normal ni expuesta al navegador.
--
--   "Suscrito al Newsletter" se determina contra
--   newsletter_subscribers.status = 'confirmed' (la fuente de verdad real,
--   ver 20260819000000_newsletter_subscribers.sql) — nunca solo por la
--   existencia del profile. El match se hace tanto por profile_id (cuando
--   la suscripción ocurrió con sesión activa) como por email (cuando
--   ocurrió sin sesión, ej. el modal del Footer, que nunca exige estar
--   autenticado) para no subcontar suscriptores reales: profile_id queda
--   NULL con más frecuencia que no.
--
--   Paginación + conteo total en una sola llamada: count(*) OVER() en cada
--   fila (evita una segunda ida a la base de datos para el total) — mismo
--   resultado que el {count:'exact'} de PostgREST que usa
--   getAdminOrdersPage en orders_service.ts, que acá no está disponible
--   porque la fuente no es una tabla sino esta función.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.admin_list_customers(
  p_search TEXT DEFAULT NULL,
  p_newsletter_only BOOLEAN DEFAULT FALSE,
  p_limit INT DEFAULT 20,
  p_offset INT DEFAULT 0
)
RETURNS TABLE (
  id UUID,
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
  WITH customers AS (
    SELECT
      p.id,
      NULLIF(
        TRIM(CONCAT_WS(' ', p.first_name, p.second_name, p.last_name, p.second_last_name)),
        ''
      ) AS full_name,
      u.email,
      p.phone,
      u.created_at,
      EXISTS (
        SELECT 1
        FROM public.newsletter_subscribers ns
        WHERE ns.status = 'confirmed'
          AND (ns.profile_id = p.id OR lower(ns.email) = lower(u.email))
      ) AS newsletter_subscribed
    FROM public.profiles p
    JOIN auth.users u ON u.id = p.id
    WHERE p.role = 'customer'
  )
  SELECT
    c.id,
    c.full_name,
    c.email,
    c.phone,
    c.newsletter_subscribed,
    count(*) OVER() AS total_count
  FROM customers c
  WHERE
    (p_search IS NULL OR TRIM(p_search) = ''
      OR c.full_name ILIKE '%' || p_search || '%'
      OR c.email ILIKE '%' || p_search || '%')
    AND (NOT p_newsletter_only OR c.newsletter_subscribed)
  ORDER BY c.created_at DESC
  LIMIT p_limit OFFSET p_offset;
$$;

COMMENT ON FUNCTION public.admin_list_customers IS 'Listado paginado/buscable de clientes (profiles.role = customer) para Admin -> Clientes: nombre completo, correo (join contra auth.users, no accesible vía PostgREST), teléfono y si están suscritos al Newsletter (contra newsletter_subscribers.status = confirmed, por profile_id o por email). total_count viene de count(*) OVER() para paginar sin una segunda consulta. Solo alcanzable con la service_role key desde código de servidor — EXECUTE revocado a PUBLIC.';

REVOKE ALL ON FUNCTION public.admin_list_customers FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_list_customers TO service_role;

COMMIT;
