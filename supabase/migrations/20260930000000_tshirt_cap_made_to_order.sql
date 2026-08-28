-- ============================================================
-- Migration: camisetas y gorras — propiedad "Bajo pedido" (made_to_order)
-- ============================================================
-- Contexto (auditoría previa a este archivo):
--   El negocio pidió poder marcar una camiseta o una gorra como "Bajo
--   pedido": un producto que se fabrica cuando se compra y no proviene de
--   un inventario físico preexistente (ver app/politicas/page.tsx, sección
--   2.3). Hoy ese concepto no existe en el esquema — solo `is_visible`
--   (visibilidad pública) y el inventario por variante (tshirt_variant_stock
--   / cap_variant_stock, "sin fila = no gestionada = disponibilidad
--   ilimitada"). "Bajo pedido" es una propiedad INDEPENDIENTE de
--   `is_visible` y NO cambia la lógica de stock/reservas/checkout: solo
--   habilita mostrar "Bajo Pedido" en vez de "En Stock" en la ficha de
--   producto y filtrar por esta condición en el panel de Admin.
--
-- Alcance:
--   1. `tshirt.made_to_order` y `cap.made_to_order`: BOOLEAN NOT NULL
--      DEFAULT FALSE. El DEFAULT FALSE es lo que garantiza que TODAS las
--      camisetas y gorras ya existentes queden exactamente igual que hoy
--      (siguen mostrando "En Stock", sin ningún cambio de comportamiento),
--      sin necesidad de un UPDATE de backfill. Mismo patrón exacto que
--      `is_visible` (BOOLEAN NOT NULL DEFAULT TRUE, ver
--      20260727000000_tshirt_gender_slug_visibility.sql) — una columna
--      booleana directa sobre la tabla del producto, no sobre sus variantes
--      (`made_to_order` es del producto entero: una camiseta es "bajo
--      pedido" o no lo es, no una talla/color puntual).
--   2. Índices `tshirt_made_to_order_idx` / `cap_made_to_order_idx`: el
--      buscador de Admin (camisetas, gorras) y la sección Stock van a
--      filtrar por esta columna, igual criterio que `tshirt_is_visible_idx`.
--
-- No incluido a propósito:
--   - No se toca `tshirt_variants` / `cap_variants` ni ninguna tabla/función
--     de stock, reservas, checkout o promociones.
--   - No se recrean `tshirt` / `cap` (siguen siendo drift, igual que el
--     resto de migraciones aditivas sobre ellas).
-- ============================================================

BEGIN;

ALTER TABLE public.tshirt
  ADD COLUMN made_to_order BOOLEAN NOT NULL DEFAULT FALSE;

ALTER TABLE public.cap
  ADD COLUMN made_to_order BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.tshirt.made_to_order IS 'Si es true, el producto se fabrica bajo pedido: en la ficha de tienda muestra "Bajo Pedido" en vez de "En Stock". Independiente de is_visible y de la lógica de inventario/reservas/checkout.';
COMMENT ON COLUMN public.cap.made_to_order IS 'Si es true, el producto se fabrica bajo pedido: en la ficha de tienda muestra "Bajo Pedido" en vez de "En Stock". Independiente de is_visible y de la lógica de inventario/reservas/checkout.';

CREATE INDEX IF NOT EXISTS tshirt_made_to_order_idx ON public.tshirt (made_to_order);
CREATE INDEX IF NOT EXISTS cap_made_to_order_idx    ON public.cap (made_to_order);

COMMIT;
