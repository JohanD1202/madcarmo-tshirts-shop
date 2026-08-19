-- ============================================================
-- Migration: tipo de producto en Colecciones (categories.product_type)
-- ============================================================
-- Contexto:
--   Gorras (public.cap, ver 20260827000000_caps_product_type.sql) va a
--   poder asociarse a Colecciones (categories), pero hoy `categories` es
--   una tabla puramente de camisetas (drift, sin creación versionada en
--   este repo, igual que `tshirt`) sin ningún concepto de "a qué tipo de
--   producto aplica". El negocio pidió que, al crear/editar una
--   colección, el admin elija explícitamente Camisetas / Gorras / Ambas,
--   selección única y obligatoria, y que esa elección determine con qué
--   tipo(s) de producto puede asociarse la colección.
--
-- Alcance:
--   1. `categories.product_type`: TEXT con CHECK restringido a
--      ('tshirt', 'cap', 'both'), NOT NULL. DEFAULT 'tshirt' a propósito:
--      todas las colecciones existentes hoy se usan exclusivamente con
--      camisetas (no existe todavía ninguna fila en `tshirt_categories`
--      vinculada conceptualmente a gorras, y `cap_categories` ni siquiera
--      existe antes de esta migración), así que el backfill correcto y
--      seguro es dejarlas tal cual están: visibles y usables para
--      Camisetas, sin migrar nada a mano.
--   2. La obligatoriedad real de "el admin debe elegir uno" se valida en
--      la capa de aplicación (formulario + servicio), igual criterio que
--      ya usa este repo para otros campos requeridos por UI pero sin
--      poder ser NOT NULL-sin-default en una tabla con filas existentes
--      (ver gender_id en 20260827000000, que si pudo ser NOT NULL sin
--      default porque `cap` arrancaba vacía — acá `categories` ya tiene
--      filas, así que sí hace falta el DEFAULT).
--
-- No incluido a propósito:
--   - No se toca `tshirt_categories`, `cap_categories` (se crea en una
--     migración aparte, 20260828000003) ni ninguna fila de `categories`.
--   - No se agrega ningún índice sobre product_type: el catálogo de
--     colecciones es pequeño (decenas de filas), un filtro por columna
--     sin índice es suficiente, mismo criterio que el resto de columnas
--     de `categories`.
-- ============================================================

BEGIN;

ALTER TABLE public.categories
  ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'tshirt';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'categories_product_type_check'
  ) THEN
    ALTER TABLE public.categories
      ADD CONSTRAINT categories_product_type_check CHECK (product_type IN ('tshirt', 'cap', 'both'));
  END IF;
END $$;

COMMENT ON COLUMN public.categories.product_type IS 'Tipo(s) de producto al que aplica esta colección: tshirt, cap o both. Selección única y obligatoria en el formulario de Admin. DEFAULT ''tshirt'' solo para backfill seguro de colecciones existentes (todas eran de camisetas antes de que Gorras tuviera colecciones).';

COMMIT;
