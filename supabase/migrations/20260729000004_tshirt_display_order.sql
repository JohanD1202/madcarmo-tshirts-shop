-- ============================================================
-- Migration: tshirt — orden manual (display_order)
-- ============================================================
-- Contexto:
--   Categorías y etiquetas ya tienen orden manual drag & drop vía
--   `display_order` (ver 20260727000001_categories_seo_lifecycle.sql y
--   20260729000002_tags_display_order.sql). El panel admin de camisetas
--   necesita el mismo mecanismo: el admin debe poder reordenar el catálogo
--   completo de productos a mano, en vez de depender únicamente de
--   `created_at`.
--
-- Alcance:
--   1. `display_order INTEGER NOT NULL DEFAULT 0`.
--   2. Backfill secuencial que preserva el orden visible actual del listado
--      (`created_at DESC`, el que usa hoy `getTshirtsPage`), para que activar
--      esta migración no reordene visualmente nada hasta que un admin
--      arrastre una fila.
--   3. Sin UNIQUE (a diferencia de `tags`): igual que `categories`, el
--      two-phase de `persistDisplayOrder` (lib/utils/reorder.ts) ya evita
--      colisiones fila-por-fila sin necesitar la constraint a nivel de base
--      de datos.
--
-- No incluido a propósito:
--   - El storefront NO se restringe por `display_order` (sigue mostrando
--     solo camisetas visibles/de categoría activa); solo cambia su criterio
--     de ORDEN de visualización (fuera del alcance de esta migración, ver
--     lib/services/tshirts_service.ts).
-- ============================================================

BEGIN;

ALTER TABLE public.tshirt
  ADD COLUMN display_order INTEGER NOT NULL DEFAULT 0;

WITH ordered AS (
  SELECT id, ROW_NUMBER() OVER (ORDER BY created_at DESC) AS rn
  FROM public.tshirt
)
UPDATE public.tshirt t
SET display_order = ordered.rn
FROM ordered
WHERE ordered.id = t.id;

COMMENT ON COLUMN public.tshirt.display_order IS 'Orden manual del catálogo en /admin/camisetas (drag & drop). Fuente de verdad del orden de aparición en el admin; ver lib/utils/reorder.ts.';

COMMIT;
