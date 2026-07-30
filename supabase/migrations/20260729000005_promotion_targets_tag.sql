-- ============================================================
-- Migration: promotion_products — permitir aplicar una promoción a
-- una etiqueta completa (además de categoría/producto individual)
-- ============================================================
-- Contexto:
--   20260727000002_promotion_targets_category.sql convirtió el objetivo de
--   `promotion_products` en polimórfico (tshirt_id XOR category_id). El
--   panel de administración necesita el mismo comportamiento para etiquetas:
--   aplicar una promoción a una etiqueta debe afectar automáticamente a toda
--   camiseta que tenga esa etiqueta (incluidas las agregadas después), igual
--   que ya ocurre con categorías vía tshirt_categories.
--
-- Alcance:
--   1. Se agrega `tag_id` (nullable, FK a tags, ON DELETE CASCADE).
--   2. El CHECK de "exactamente un objetivo" pasa de dos a tres columnas.
--   3. Índice único parcial para (promotion_id, tag_id), mismo criterio que
--      el de category_id: evita aplicar la misma promoción dos veces a la
--      misma etiqueta.
--
-- No incluido a propósito:
--   - Lógica de cálculo/aplicación del descuento (fuera de alcance, igual
--     que en las migraciones anteriores de esta tabla).
-- ============================================================

BEGIN;

ALTER TABLE public.promotion_products
  ADD COLUMN tag_id UUID REFERENCES public.tags(id) ON DELETE CASCADE;

ALTER TABLE public.promotion_products
  DROP CONSTRAINT promotion_products_one_target;

ALTER TABLE public.promotion_products
  ADD CONSTRAINT promotion_products_one_target CHECK (
    (CASE WHEN tshirt_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN category_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN tag_id IS NOT NULL THEN 1 ELSE 0 END)
    = 1
  );

CREATE UNIQUE INDEX IF NOT EXISTS promotion_products_promotion_tag_key
  ON public.promotion_products (promotion_id, tag_id)
  WHERE tag_id IS NOT NULL;

COMMENT ON COLUMN public.promotion_products.tag_id IS 'Objetivo cuando la promoción se aplica a toda una etiqueta (incluye camisetas agregadas después). Mutuamente excluyente con tshirt_id/category_id.';

COMMIT;
