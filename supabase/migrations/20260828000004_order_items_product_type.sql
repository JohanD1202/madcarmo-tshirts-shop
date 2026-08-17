-- ============================================================
-- Migration: order_items admite un segundo tipo de producto (cap)
-- ============================================================
-- Contexto:
--   El carrito y el checkout van a soportar Gorras además de Camisetas
--   (ver 20260828000005_checkout_support_cap_product_type.sql para las
--   funciones que consumen esto). `order_items.product_id` tiene hoy una
--   FK dura a `public.tshirt(id) ON DELETE SET NULL` (agregada en
--   20260802000000_orders_payment_structure_improvement.sql) que
--   impediría insertar un item cuyo producto sea una gorra.
--
-- Alcance:
--   1. Se elimina la FK de `product_id` hacia `tshirt`: pasa a ser una
--      referencia "blanda" (sin FK), igual que ya lo son
--      `order_items.variant_id` (nunca tuvo FK) y `product_reference`/
--      `sku` (copias congeladas, sin vínculo vivo). No se pierde
--      capacidad real: la FK original solo protegía contra un
--      product_id inexistente, algo que ya validan las funciones RPC
--      server-side (prepare_wompi_payment) antes de insertar, tal como
--      ya hacían para camisetas.
--   2. `order_items.product_type`: TEXT CHECK ('tshirt', 'cap'), NOT
--      NULL DEFAULT 'tshirt'. Backfill seguro: todo pedido existente es
--      de camisetas (gorras no participaban del checkout antes de esta
--      migración).
--
-- No incluido a propósito:
--   - No se agrega ninguna FK "polimórfica" (trigger o CHECK cruzado que
--     valide product_id contra tshirt o cap según product_type): igual
--     que el resto de `order_items`, la integridad de estos campos ya
--     congelados se garantiza en el momento de la inserción (dentro de
--     las funciones SECURITY DEFINER del checkout), no con constraints
--     de esquema — mismo criterio que ya aplica hoy a variant_id.
--   - No se toca `product_reference`, `sku`, `color`, `size`,
--     `image_url`, `product_name`, `unit_price`: siguen siendo la
--     fotografía de venta congelada, sin cambios de contrato.
-- ============================================================

BEGIN;

ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS order_items_product_id_fkey;

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'tshirt';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'order_items_product_type_check'
  ) THEN
    ALTER TABLE public.order_items
      ADD CONSTRAINT order_items_product_type_check CHECK (product_type IN ('tshirt', 'cap'));
  END IF;
END $$;

COMMENT ON COLUMN public.order_items.product_id IS 'Vínculo "blando" (sin FK) a tshirt.id o cap.id según product_type — NULL si el producto fue eliminado después de la compra o nunca se resolvió. No usar para historial: usar las columnas congeladas (product_name, color, size, image_url, unit_price).';
COMMENT ON COLUMN public.order_items.product_type IS 'Qué tabla de producto originó este item: tshirt o cap. DEFAULT ''tshirt'' para backfill seguro de pedidos existentes (gorras no existían en el checkout antes de esta migración).';

COMMIT;
