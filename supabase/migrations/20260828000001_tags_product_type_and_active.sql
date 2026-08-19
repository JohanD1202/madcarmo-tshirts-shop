-- ============================================================
-- Migration: tipo de producto y estado activo en Etiquetas (tags)
-- ============================================================
-- Contexto:
--   Mismo motivo que 20260828000000_categories_product_type.sql, pero
--   sobre `tags` (ver 20260729000001_tshirt_tags.sql): al crear/editar
--   una etiqueta el admin debe elegir Camisetas / Gorras / Ambas, y esa
--   elección determina qué colecciones (categories.product_type
--   correspondiente) se ofrecen para asociar en el ChipMultiSelect de
--   colecciones. A diferencia de category_tags (que vincula category_id
--   + tag_id sin ninguna noción de tipo, y por eso NO se toca acá), el
--   tipo de producto de una etiqueta se persiste como columna propia en
--   vez de inferirse de sus colecciones asociadas: así el formulario de
--   edición sabe qué mostrar sin ambigüedad, incluso si la etiqueta
--   todavía no tiene ninguna colección asignada.
--
--   Adicionalmente, el negocio pidió reemplazar la columna "Creada" del
--   listado de Etiquetas por un estado Activa/Inactiva con el mismo
--   comportamiento que ya tiene categories.active (toggle inmediato, sin
--   confirmación, sin borrar la etiqueta) — hoy `tags` no tiene ningún
--   concepto de activo/inactivo.
--
-- Alcance:
--   1. `tags.product_type`: mismo tipo/CHECK/DEFAULT que
--      categories.product_type ('tshirt' por defecto — todas las
--      etiquetas existentes se usan hoy exclusivamente con camisetas).
--   2. `tags.active`: BOOLEAN NOT NULL DEFAULT TRUE, mismo contrato que
--      categories.active (ver 20260727000001_categories_seo_lifecycle.sql
--      o donde se haya agregado esa columna): todas las etiquetas
--      existentes quedan activas, comportamiento idéntico al actual
--      (nunca se filtraban por estado porque no existía la columna).
--
-- No incluido a propósito:
--   - No se toca category_tags: sigue siendo agnóstica de tipo de
--     producto (vincula category_id/tag_id sin importar si esa colección
--     es de camisetas, gorras o ambas).
--   - No se filtra retroactivamente ninguna consulta existente por
--     `active`: ese cambio de comportamiento (respetar el estado también
--     en la tienda pública) es responsabilidad de la capa de servicios,
--     no de esta migración.
-- ============================================================

BEGIN;

ALTER TABLE public.tags
  ADD COLUMN IF NOT EXISTS product_type TEXT NOT NULL DEFAULT 'tshirt',
  ADD COLUMN IF NOT EXISTS active       BOOLEAN NOT NULL DEFAULT TRUE;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'tags_product_type_check'
  ) THEN
    ALTER TABLE public.tags
      ADD CONSTRAINT tags_product_type_check CHECK (product_type IN ('tshirt', 'cap', 'both'));
  END IF;
END $$;

COMMENT ON COLUMN public.tags.product_type IS 'Tipo(s) de producto al que aplica esta etiqueta: tshirt, cap o both. Selección única y obligatoria en el formulario de Admin; determina qué colecciones se ofrecen para asociar.';
COMMENT ON COLUMN public.tags.active IS 'Estado Activa/Inactiva de la etiqueta (mismo contrato que categories.active): toggle inmediato desde /admin/etiquetas, sin borrar la fila. Debe respetarse también en los filtros públicos de la tienda.';

COMMIT;
