-- ============================================================
-- Migration: colección obligatoria y etiquetas opcionales para Gorras
-- ============================================================
-- Contexto:
--   Gorras (public.cap) se creó a propósito sin category_id/tag_id (ver
--   20260827000000_caps_product_type.sql, sección "No incluido a
--   propósito"), dejando esa asociación para una tarea posterior. Esa
--   tarea es esta: toda gorra debe pertenecer obligatoriamente a una
--   Colección, y puede tener múltiples Etiquetas opcionales — mismo
--   modelo que ya usa `tshirt` con `tshirt_categories`/`tshirt_tags`
--   (20260729000000/20260729000001).
--
-- Alcance:
--   1. `cap_categories` / `cap_tags`: tablas puente many-to-many, mismo
--      patrón exacto que tshirt_categories/tshirt_tags (PK compuesta
--      sobre ambas columnas, ON DELETE CASCADE en ambos lados, RLS
--      "anyone can view" / "only admin manages" vía public.is_admin()).
--   2. La colección es obligatoria a nivel de APLICACIÓN (formulario +
--      servicio), no con una columna NOT NULL en `cap`: mismo criterio
--      que ya usa tshirt_categories (many-to-many sin mínimo de filas
--      forzado en DB) — permite además que, si el negocio pidiera en el
--      futuro más de una colección por gorra, no haga falta ningún
--      cambio de esquema.
--   3. `categories`/`tags` NO se duplican para Gorras: son las MISMAS
--      tablas que ya usa Camisetas (ahora con `product_type`, ver
--      20260828000000/20260828000001), así que una colección/etiqueta
--      marcada 'cap' o 'both' queda inmediatamente disponible para
--      asociarse a gorras sin ninguna migración de datos adicional.
--   4. `category_tags` (category_id <-> tag_id, 20260729000003) se
--      reutiliza tal cual: es agnóstica de tipo de producto, sigue
--      sirviendo igual para filtrar qué etiquetas mostrar según la
--      colección elegida, sin importar si esa colección es de camisetas
--      o de gorras.
--
-- No incluido a propósito:
--   - No se toca `cap`, `tshirt_categories`, `tshirt_tags` ni
--     `category_tags`.
--   - No se backfillea ninguna fila: `cap_categories`/`cap_tags` arrancan
--     vacías: las gorras ya creadas desde el CRUD actual (sin colección)
--     simplemente no tendrán fila hasta que el admin las edite y elija
--     una — el formulario de edición debe seguir permitiendo guardar
--     otros cambios aunque la gorra todavía no tenga colección, pero
--     exigirá elegir una en cuanto se abra el formulario (mismo
--     criterio que camisetas: ChipMultiSelect required en el form, no un
--     bloqueo retroactivo por SQL).
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.cap_categories (
  cap_id      UUID NOT NULL REFERENCES public.cap(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  PRIMARY KEY (cap_id, category_id)
);

CREATE INDEX IF NOT EXISTS cap_categories_category_id_idx ON public.cap_categories (category_id);

CREATE TABLE IF NOT EXISTS public.cap_tags (
  cap_id UUID NOT NULL REFERENCES public.cap(id) ON DELETE CASCADE,
  tag_id UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (cap_id, tag_id)
);

CREATE INDEX IF NOT EXISTS cap_tags_tag_id_idx ON public.cap_tags (tag_id);

COMMENT ON TABLE public.cap_categories IS 'Colección(es) de una gorra. Obligatoria a nivel de aplicación (mismo criterio que tshirt_categories), no de esquema.';
COMMENT ON TABLE public.cap_tags IS 'Etiqueta(s) opcionales de una gorra. Mismo patrón que tshirt_tags.';

ALTER TABLE public.cap_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cap_tags       ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cap_categories' AND policyname = 'anyone can view cap_categories'
  ) THEN
    CREATE POLICY "anyone can view cap_categories"
      ON public.cap_categories FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cap_categories' AND policyname = 'only admin manages cap_categories'
  ) THEN
    CREATE POLICY "only admin manages cap_categories"
      ON public.cap_categories FOR ALL
      USING (public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cap_tags' AND policyname = 'anyone can view cap_tags'
  ) THEN
    CREATE POLICY "anyone can view cap_tags"
      ON public.cap_tags FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies WHERE schemaname = 'public' AND tablename = 'cap_tags' AND policyname = 'only admin manages cap_tags'
  ) THEN
    CREATE POLICY "only admin manages cap_tags"
      ON public.cap_tags FOR ALL
      USING (public.is_admin());
  END IF;
END $$;

COMMIT;
