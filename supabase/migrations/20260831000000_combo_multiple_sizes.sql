-- ============================================================
-- Migration: Combos — múltiples tallas disponibles (no solo una)
-- ============================================================
-- Contexto:
--   `combo.size` (agregada en 20260829000000_combos.sql) es una única
--   columna TEXT nullable: un Combo solo podía ofrecer UNA talla para sus
--   camisetas. El negocio pidió poder elegir 1, 2 o todas las tallas
--   disponibles (el mismo catálogo que ya usa Camisetas — XS/S/M/L/XL/XXL,
--   ver tshirt_variants.size / lib/constants/size_order.ts) como tallas
--   habilitadas para el Combo.
--
--   Se reemplaza la columna única por una tabla `combo_sizes` (una fila por
--   talla habilitada) en vez de, por ejemplo, un array `TEXT[]` — mismo
--   criterio relacional que ya usa el resto del esquema para "N valores
--   asociados a una fila" (combo_categories, combo_tags, cap_categories,
--   tshirt_variants...): nunca una columna array en este proyecto. Sigue
--   siendo una tabla puente simple sin `id` propio (igual que
--   combo_categories/combo_tags, no un "variant" con atributos propios como
--   tshirt_variants): cada fila es solo "esta talla está habilitada para
--   este Combo", nada más que guardar por fila.
--
--   Sigue siendo el mismo rol arquitectónico que ya tenía `combo.size`
--   (ver 20260829000000_combos.sql): estas tallas son la referencia
--   compartida por TODAS las camisetas incluidas en el Combo (no una talla
--   por camiseta individual) — combo_tshirt_items sigue sin columna de
--   talla propia por el mismo motivo documentado ahí (una sola fuente de
--   verdad, imposible de desincronizar).
--
-- Alcance:
--   1. `combo_sizes`: tabla puente nueva (combo_id, size), PK compuesta,
--      CHECK del mismo dominio que ya usa tshirt_variants.size, ON DELETE
--      CASCADE hacia combo. RLS "anyone can view" / "only admin manages",
--      mismo patrón que combo_categories/combo_tags.
--   2. Backfill: cada Combo que ya tuviera `size` no nulo pasa a tener una
--      fila en `combo_sizes` con esa misma talla — ningún Combo pierde su
--      talla ya elegida. Los Combos sin camisetas (size NULL) simplemente
--      no generan ninguna fila, igual que antes no tenían valor.
--   3. `combo.size` se elimina: ya no es la fuente de verdad, queda
--      completamente reemplazada por `combo_sizes`.
--
-- No incluido a propósito:
--   - Sin mínimo de filas forzado en el esquema ("al menos una talla si el
--     Combo tiene camisetas" sigue siendo una regla de aplicación, igual
--     criterio que ya se usó para combo_categories/combo_tshirt_items en
--     20260829000000/20260830000000 — un Combo se crea en varios pasos
--     desde el formulario, no puede depender de un CHECK/trigger que exija
--     tener ya sus tallas antes de existir la fila).
--   - No se toca combo_tshirt_items/combo_cap_items/combo_categories/
--     combo_tags/combo_images ni ninguna otra tabla existente.
-- ============================================================

BEGIN;

CREATE TABLE public.combo_sizes (
  combo_id  UUID NOT NULL REFERENCES public.combo(id) ON DELETE CASCADE,
  size      TEXT NOT NULL CHECK (size IN ('XS', 'S', 'M', 'L', 'XL', 'XXL')),
  PRIMARY KEY (combo_id, size)
);

COMMENT ON TABLE public.combo_sizes IS 'Tallas habilitadas para un Combo (1, 2 o todas) — reemplaza a la antigua columna combo.size (single-valued). Todas las camisetas del Combo comparten este mismo conjunto de tallas disponibles (ver combo_tshirt_items, que a propósito no tiene columna de talla propia). Obligatoria a nivel de aplicación cuando el Combo incluye camisetas, no de esquema.';

-- Backfill: preserva la talla ya elegida de cada Combo existente antes de
-- eliminar la columna.
INSERT INTO public.combo_sizes (combo_id, size)
SELECT id, size FROM public.combo WHERE size IS NOT NULL;

ALTER TABLE public.combo
  DROP COLUMN size;

ALTER TABLE public.combo_sizes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view combo_sizes"
  ON public.combo_sizes FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages combo_sizes"
  ON public.combo_sizes FOR ALL
  USING (public.is_admin());

COMMIT;
