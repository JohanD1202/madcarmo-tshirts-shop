-- ============================================================
-- Migration: promotion_products — permitir aplicar una promoción
-- directamente a un Combo
-- ============================================================
-- Contexto:
--   `promotion_products` ya es un objetivo polimórfico (exactamente uno de
--   tshirt_id / category_id / tag_id / gender_id presente por fila, ver
--   20260727000002_promotion_targets_category.sql,
--   20260729000005_promotion_targets_tag.sql,
--   20260811000000_promotion_targets_gender.sql). Los Combos necesitan
--   poder recibir una promoción igual que una camiseta individual
--   (requisito "los Combos deben poder participar en el sistema de
--   promociones existente, reutilizando la arquitectura actual").
--
--   Alcance deliberadamente acotado a targeting DIRECTO (un Combo
--   puntual), igual que tshirt_id — NO se extiende category_id/tag_id/
--   gender_id para que además "hereden" descuento hacia Combos: esas tres
--   columnas siguen resolviéndose exclusivamente contra
--   tshirt_categories/tshirt_tags/tshirt_genders (ver
--   getActivePromotionsForProducts/getTshirtIdsOnSale en
--   promotions_service.ts, que esta migración NO toca) — extender esa
--   resolución para que además considere combo_categories/combo.gender_id
--   tocaría el cálculo de precios que hoy usa en vivo el storefront de
--   Camisetas, un riesgo innecesario para un tipo de producto (Combos)
--   que todavía no tiene ficha pública ni carrito/checkout propios. Un
--   Combo se agrega a una promoción eligiéndolo puntualmente (mismo flujo
--   que "Aplicar a producto" ya ofrece para camisetas), nunca heredando
--   una promoción de colección/etiqueta/género.
--
-- Alcance:
--   1. Se agrega `combo_id` (nullable, FK a combo, ON DELETE CASCADE: si
--      se borra un Combo, sus asignaciones de promoción también deben
--      desaparecer — mismo criterio que category_id).
--   2. El CHECK de "exactamente un objetivo" pasa de cuatro a cinco
--      columnas.
--   3. Índice único parcial para (promotion_id, combo_id), mismo criterio
--      que tshirt_id/category_id/tag_id/gender_id: evita aplicar la misma
--      promoción dos veces al mismo Combo.
--
-- No incluido a propósito:
--   - No se extiende la resolución de category_id/tag_id/gender_id hacia
--     Combos (ver contexto arriba).
--   - No se toca order_items, checkout ni ninguna función de pricing del
--     storefront: Combos no participa todavía del carrito/checkout.
-- ============================================================

BEGIN;

ALTER TABLE public.promotion_products
  ADD COLUMN combo_id UUID REFERENCES public.combo(id) ON DELETE CASCADE;

ALTER TABLE public.promotion_products
  DROP CONSTRAINT promotion_products_one_target;

ALTER TABLE public.promotion_products
  ADD CONSTRAINT promotion_products_one_target CHECK (
    (CASE WHEN tshirt_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN category_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN tag_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN gender_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN combo_id IS NOT NULL THEN 1 ELSE 0 END)
    = 1
  );

CREATE UNIQUE INDEX IF NOT EXISTS promotion_products_promotion_combo_key
  ON public.promotion_products (promotion_id, combo_id)
  WHERE combo_id IS NOT NULL;

COMMENT ON COLUMN public.promotion_products.combo_id IS 'Objetivo cuando la promoción se aplica directamente a un Combo puntual (mismo criterio que tshirt_id). Mutuamente excluyente con tshirt_id/category_id/tag_id/gender_id. Sin herencia por colección/etiqueta/género (ver 20260830010000_combo_promotion_targets.sql).';

COMMIT;
