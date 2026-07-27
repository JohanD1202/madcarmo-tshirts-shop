-- ============================================================
-- Migration: categories — SEO, orden de aparición y ciclo de vida
-- ============================================================
-- Contexto:
--   `categories` hoy solo tiene id/name/slug/created_at (regularizada como
--   drift en 20260726150000_checkout_database_refactor.sql). El CRUD
--   completo de categorías necesita administrar SEO (meta title/
--   description), orden de aparición, y activar/desactivar una categoría
--   completa sin borrarla físicamente.
--
-- Alcance:
--   1. `active`: activar/desactivar una categoría. Todas las camisetas de
--      una categoría desactivada dejan de ser visibles en el storefront de
--      forma inmediata — pero esto se resuelve en la capa de servicio como
--      un filtro de lectura (`categories.active = true`), NUNCA
--      sobrescribiendo `tshirt.is_visible` de cada producto. Así se evita
--      que reactivar la categoría "revele" productos que un admin había
--      ocultado individualmente por otro motivo.
--   2. `meta_title` / `meta_description`: campos SEO editables desde el
--      admin. Nullable: no todas las categorías necesitan override de SEO
--      desde el día uno.
--   3. `display_order`: orden de aparición manual en listados de admin
--      (y, a futuro, en cualquier nav/landing pública de categorías).
--   4. `updated_at`: igual que `created_at` (que ya existía), pero
--      mantenido automáticamente por un trigger genérico
--      `public.set_updated_at()`, reutilizable por cualquier tabla futura
--      que necesite el mismo campo.
--
-- RLS:
--   La policy pública de SELECT pasa de `USING (TRUE)` a
--   `USING (active = TRUE OR public.is_admin())`: el público deja de ver
--   categorías desactivadas, pero el admin (vía is_admin(), misma función
--   que el resto del panel) sigue viendo todas para poder reactivarlas o
--   editarlas. La policy de admin (FOR ALL) no cambia.
-- ============================================================

BEGIN;

ALTER TABLE public.categories
  ADD COLUMN active           BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN meta_title       TEXT,
  ADD COLUMN meta_description TEXT,
  ADD COLUMN display_order    INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW();

COMMENT ON COLUMN public.categories.active IS 'Si es FALSE, la categoría y todas sus camisetas dejan de mostrarse en el storefront (filtro de lectura, no cascada física sobre tshirt.is_visible).';
COMMENT ON COLUMN public.categories.display_order IS 'Orden manual de aparición en listados de categorías, ascendente.';

-- Backfill único de display_order (todas las filas existentes quedarían en
-- 0 por el DEFAULT): se asigna un orden inicial por nombre para que el
-- admin arranque con una lista ya ordenada en vez de todo empatado en 0.
WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY name) AS rn
  FROM public.categories
)
UPDATE public.categories c
SET display_order = ordered.rn
FROM ordered
WHERE c.id = ordered.id;

-- Trigger genérico de updated_at, reutilizable por cualquier tabla futura.
CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = NOW();
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS set_categories_updated_at ON public.categories;

CREATE TRIGGER set_categories_updated_at
BEFORE UPDATE ON public.categories
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- RLS: el público solo debe ver categorías activas; el admin sigue viendo
-- todas (necesario para poder reactivar/editar una categoría desactivada).
DROP POLICY IF EXISTS "anyone can view categories" ON public.categories;

CREATE POLICY "anyone can view active categories"
  ON public.categories FOR SELECT
  USING (active = TRUE OR public.is_admin());

COMMIT;
