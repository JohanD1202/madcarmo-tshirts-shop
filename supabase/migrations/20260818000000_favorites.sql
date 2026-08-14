-- ============================================================
-- Migration: Camisetas Favoritas
-- ============================================================
-- Contexto:
--   Sección "Mis Favoritos" de Mi Cuenta (nav ya existente en
--   AccountNavigation.tsx / app/mi-cuenta/favoritos) necesita persistir
--   qué camisetas marcó cada usuario como favorita. No existía ninguna
--   tabla de favoritos/wishlist — se crea acá, siguiendo el mismo patrón
--   que public.addresses (20260806010000_account_addresses.sql): tabla
--   simple por perfil, RLS "dueño gestiona lo propio", sin policy de admin
--   (no hay panel de administración de favoritos).
--
--   Sin columna `updated_at` ni UPDATE: un favorito no se edita, solo se
--   agrega o se quita (INSERT/DELETE) — igual de simple que
--   order_status_history, sin necesidad de trigger set_updated_at.
--
--   Restricción de duplicados: UNIQUE (profile_id, tshirt_id) a nivel de
--   base de datos (no solo validación en la app) — así "agregar a
--   Favoritos" desde el cliente puede hacerse con un UPSERT
--   (ignoreDuplicates) sin arriesgar dos filas para el mismo par
--   usuario+camiseta ni bajo clics concurrentes.
-- ============================================================

BEGIN;

CREATE TABLE public.favorites (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  tshirt_id   UUID NOT NULL REFERENCES public.tshirt(id) ON DELETE CASCADE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (profile_id, tshirt_id)
);

CREATE INDEX ON public.favorites (profile_id);
CREATE INDEX ON public.favorites (tshirt_id);

COMMENT ON TABLE public.favorites IS 'Camisetas que un usuario marcó como favoritas (sección "Mis Favoritos" de Mi Cuenta). UNIQUE (profile_id, tshirt_id) impide duplicados; ON DELETE CASCADE en ambas FK para que borrar un perfil o una camiseta limpie sus favoritos automáticamente.';

ALTER TABLE public.favorites ENABLE ROW LEVEL SECURITY;

-- Dueño gestiona sus propios favoritos. Mismo patrón que public.addresses:
-- profile_id = auth.uid(). Sin policy de UPDATE (favoritos no se editan,
-- solo se agregan/quitan) ni de admin (no hay gestión de favoritos desde
-- el panel).
CREATE POLICY "owner selects own favorites"
  ON public.favorites FOR SELECT
  USING (profile_id = auth.uid());

CREATE POLICY "owner inserts own favorites"
  ON public.favorites FOR INSERT
  WITH CHECK (profile_id = auth.uid());

CREATE POLICY "owner deletes own favorites"
  ON public.favorites FOR DELETE
  USING (profile_id = auth.uid());

COMMIT;
