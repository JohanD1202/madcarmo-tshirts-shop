-- ============================================================
-- Migration: category_tags — relación muchos a muchos categoría <-> etiqueta
-- ============================================================
-- Contexto:
--   Las etiquetas eran globales (sin relación a categorías), lo que
--   permitía asignar combinaciones sin sentido a una camiseta (ej.
--   categoría "Weed Urbano" + tag "Rock", que nunca coincide con ningún
--   filtro real de la tienda). Se agrega una tabla puente para declarar a
--   qué categoría(s) pertenece estructuralmente cada etiqueta.
--
--   Deliberadamente NO se agrega `category_id` a `tags` (columna escalar):
--   el pedido explícito es mantener flexibilidad para que una misma
--   etiqueta (ej. "Streetwear") pueda pertenecer a varias categorías a la
--   vez, igual que category/gender ya son many-to-many respecto a tshirt.
--
-- Alcance:
--   `category_tags`: tabla puente many-to-many, mismo patrón que
--   tshirt_categories / tshirt_genders / tshirt_tags (ver
--   20260729000000_tshirt_categories_genders_many_to_many.sql y
--   20260729000001_tshirt_tags.sql).
--
-- No incluido a propósito:
--   - Sin backfill: las 8 etiquetas semilla no tienen una categoría
--     "correcta" evidente sin una decisión de negocio, así que quedan sin
--     categoría asignada hasta que el admin las edite desde
--     /admin/etiquetas. El form de etiquetas ahora exige >= 1 categoría al
--     crear o editar, pero eso no se fuerza retroactivamente sobre datos
--     existentes — hasta que se reasignen, esas etiquetas no aparecerán en
--     el dropdown del header ni en los filtros de tienda (ambos ahora
--     filtran por pertenencia estructural, ver tags_service.ts).
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.category_tags (
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  tag_id      UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (category_id, tag_id)
);

CREATE INDEX IF NOT EXISTS category_tags_tag_id_idx ON public.category_tags (tag_id);

ALTER TABLE public.category_tags ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'category_tags' AND policyname = 'anyone can view category_tags'
  ) THEN
    CREATE POLICY "anyone can view category_tags"
      ON public.category_tags FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'category_tags' AND policyname = 'only admin manages category_tags'
  ) THEN
    CREATE POLICY "only admin manages category_tags"
      ON public.category_tags FOR ALL
      USING (public.is_admin());
  END IF;
END $$;

COMMIT;
