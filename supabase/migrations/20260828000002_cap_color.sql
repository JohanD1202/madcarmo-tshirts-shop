-- ============================================================
-- Migration: color obligatorio en Gorras (public.cap)
-- ============================================================
-- Contexto:
--   El negocio pidió que cada gorra tenga exactamente 1 color
--   obligatorio, elegido al crearla (selección única, no una lista). A
--   diferencia de camisetas — donde el color vive en `tshirt_variants`
--   porque una misma camiseta puede tener varias combinaciones
--   color+talla — una gorra tiene una sola variante de talla ('U', ver
--   20260827000000_caps_product_type.sql) y un único color fijo del
--   producto entero, no de una variante. Por eso el color se agrega
--   directamente en `cap`, con el mismo criterio que ya se usó ahí para
--   `gender_id`: "un solo valor obligatorio por gorra" es una columna del
--   propio producto, no una tabla puente ni una columna de
--   `cap_variants`.
--
-- Alcance:
--   1. `cap.color`: nombre comercial del color (TEXT), mismo concepto que
--      `tshirt_variants.color` — texto libre, sugerido desde
--      lib/constants/color_palette.ts (APPAREL_COLOR_PALETTE) pero
--      editable por el admin, nunca una FK a una tabla de colores (no
--      existe tal tabla; tshirt tampoco la tiene).
--   2. `cap.color_hex`: hex del swatch elegido (TEXT), para poder pintar
--      el mismo círculo de color en la ficha pública sin tener que
--      resolverlo por nombre contra la paleta en cada render.
--   3. Ambas NOT NULL con DEFAULT ('Negro' / '#000000') únicamente por
--      seguridad de backfill sobre gorras ya creadas desde el admin
--      (CRUD ya está en producción, ver 579e3f5 "feat: add CRUD for
--      caps") — la capa de aplicación (CapForm, carga/edición masiva)
--      siempre exige elegir un color explícito, igual que ya hace con
--      gender_id, y nunca deja que una gorra nueva se guarde con el
--      DEFAULT implícito sin que el admin lo haya elegido a propósito.
--
-- No incluido a propósito:
--   - No se agrega color a `cap_variants`: sigue representando
--     únicamente la talla (ver contexto de esa tabla en
--     20260827000000_caps_product_type.sql), sin cambios.
--   - No se crea ninguna tabla de colores ni se toca `tshirt_variants`.
-- ============================================================

BEGIN;

ALTER TABLE public.cap
  ADD COLUMN IF NOT EXISTS color     TEXT NOT NULL DEFAULT 'Negro',
  ADD COLUMN IF NOT EXISTS color_hex TEXT NOT NULL DEFAULT '#000000';

COMMENT ON COLUMN public.cap.color IS 'Nombre comercial del único color de la gorra (obligatorio, selección única al crear/editar — ver CapForm). DEFAULT solo para backfill seguro; la aplicación siempre exige elegirlo explícitamente.';
COMMENT ON COLUMN public.cap.color_hex IS 'Hex del swatch elegido para `color` (ver lib/constants/color_palette.ts), usado para pintar el círculo de color sin resolverlo por nombre en cada render.';

COMMIT;
