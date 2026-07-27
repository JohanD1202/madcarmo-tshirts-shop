-- ============================================================
-- Migration: promotion_products — permitir aplicar una promoción a
-- una categoría completa (no solo a una camiseta individual)
-- ============================================================
-- Contexto:
--   `promotion_products` (creada en 20260726150000_checkout_database_
--   refactor.sql) solo modela "promoción aplicada a UNA camiseta"
--   (tshirt_id NOT NULL). El panel de administración necesita poder
--   aplicar una promoción a una categoría entera (ej. toda "Rock" en
--   Sale). Duplicar una fila por cada camiseta de la categoría no sirve:
--   una camiseta agregada después a esa categoría no heredaría la
--   promoción. En vez de eso, `promotion_products` pasa a tener un
--   objetivo polimórfico: cada fila apunta a un producto O a una
--   categoría, nunca a ambos ni a ninguno.
--
--   Auditoría previa (igual que en la migración de FASE 2 de customer):
--   se buscó en todo el proyecto (código, tipos, servicios, componentes)
--   cualquier referencia a `promotion_products` / `promotions` /
--   `coupons`. Resultado: ninguna — la migración original los creó "solo
--   esquema, sin lógica de aplicación todavía" y ningún código los usa
--   hasta ahora. Este ALTER es, por lo tanto, seguro: no hay filas reales
--   ni consultas existentes que dependan de `tshirt_id NOT NULL`.
--
-- Alcance:
--   1. `tshirt_id` deja de ser NOT NULL.
--   2. Se agrega `category_id` (nullable, FK a categories, ON DELETE
--      CASCADE: si se borra una categoría — solo posible sin camisetas
--      asociadas, ver servicio de categorías — sus asignaciones de
--      promoción también deben desaparecer).
--   3. CHECK `exactamente uno de los dos` presente por fila.
--   4. Índice único parcial para (promotion_id, category_id): evita
--      aplicar la misma promoción dos veces a la misma categoría. El
--      UNIQUE(promotion_id, tshirt_id) original no se toca: Postgres ya
--      ignora en una UNIQUE cualquier fila donde la columna comparada sea
--      NULL, así que las filas de tipo categoría (tshirt_id NULL) nunca
--      chocan contra él.
--
-- No incluido a propósito:
--   - Lógica de cálculo/aplicación del descuento (sigue fuera de alcance,
--     igual que en la migración original).
--   - No se renombra la tabla: sigue sin haber ningún código que la use,
--     así que mantener el nombre evita una migración de renombrado sin
--     beneficio real hoy.
-- ============================================================

BEGIN;

ALTER TABLE public.promotion_products
  ALTER COLUMN tshirt_id DROP NOT NULL,
  ADD COLUMN category_id UUID REFERENCES public.categories(id) ON DELETE CASCADE;

ALTER TABLE public.promotion_products
  ADD CONSTRAINT promotion_products_one_target CHECK (
    (tshirt_id IS NOT NULL) <> (category_id IS NOT NULL)
  );

CREATE UNIQUE INDEX IF NOT EXISTS promotion_products_promotion_category_key
  ON public.promotion_products (promotion_id, category_id)
  WHERE category_id IS NOT NULL;

COMMENT ON COLUMN public.promotion_products.tshirt_id IS 'Objetivo cuando la promoción se aplica a una camiseta individual. Mutuamente excluyente con category_id.';
COMMENT ON COLUMN public.promotion_products.category_id IS 'Objetivo cuando la promoción se aplica a toda una categoría (incluye camisetas agregadas después). Mutuamente excluyente con tshirt_id.';

COMMIT;
