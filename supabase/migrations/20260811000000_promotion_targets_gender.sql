-- ============================================================
-- Migration: promotion_products — permitir aplicar una promoción a
-- uno o varios géneros (además de categoría/etiqueta/producto individual)
-- ============================================================
-- Contexto:
--   20260727000002_promotion_targets_category.sql y
--   20260729000005_promotion_targets_tag.sql convirtieron el objetivo de
--   `promotion_products` en polimórfico (tshirt_id XOR category_id XOR
--   tag_id). El panel de administración necesita el mismo comportamiento
--   para género: aplicar una promoción a "Hombre" debe afectar
--   automáticamente a toda camiseta con ese género (incluidas las
--   agregadas después), igual que ya ocurre con categorías/etiquetas vía
--   tshirt_categories/tshirt_tags. Género ya es una tabla propia
--   (public.genders, ver 20260729000000_tshirt_categories_genders_many_
--   to_many.sql) con su propia tabla puente tshirt_genders — se reutiliza
--   esa misma tabla `genders` como referencia, sin inventar una estructura
--   paralela. Para aplicar una promoción a VARIOS géneros a la vez, el
--   admin simplemente inserta una fila por género elegido (mismo patrón
--   que aplicar a varias categorías/etiquetas a la vez).
--
-- Alcance:
--   1. Se agrega `gender_id` (nullable, FK a genders, ON DELETE CASCADE).
--   2. El CHECK de "exactamente un objetivo" pasa de tres a cuatro columnas.
--   3. Índice único parcial para (promotion_id, gender_id), mismo criterio
--      que category_id/tag_id: evita aplicar la misma promoción dos veces
--      al mismo género.
--
-- No incluido a propósito:
--   - Lógica de cálculo/aplicación del descuento (fuera de alcance, igual
--     que en las migraciones anteriores de esta tabla).
-- ============================================================

BEGIN;

ALTER TABLE public.promotion_products
  ADD COLUMN gender_id UUID REFERENCES public.genders(id) ON DELETE CASCADE;

ALTER TABLE public.promotion_products
  DROP CONSTRAINT promotion_products_one_target;

ALTER TABLE public.promotion_products
  ADD CONSTRAINT promotion_products_one_target CHECK (
    (CASE WHEN tshirt_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN category_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN tag_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN gender_id IS NOT NULL THEN 1 ELSE 0 END)
    = 1
  );

CREATE UNIQUE INDEX IF NOT EXISTS promotion_products_promotion_gender_key
  ON public.promotion_products (promotion_id, gender_id)
  WHERE gender_id IS NOT NULL;

COMMENT ON COLUMN public.promotion_products.gender_id IS 'Objetivo cuando la promoción se aplica a todo un género (incluye camisetas agregadas después). Mutuamente excluyente con tshirt_id/category_id/tag_id.';

COMMIT;
