-- ============================================================
-- Migration: tags — tercera clasificación opcional para tshirt
-- ============================================================
-- Contexto:
--   Categorías y géneros ya son many-to-many y obligatorios (>= 1). Se
--   agrega una tercera clasificación independiente, `tags` (estilos o
--   conceptos de diseño: City, Streetwear, Vintage...), que a diferencia
--   de categoría/género es OPCIONAL: una camiseta puede tener 0 o más.
--
-- Alcance:
--   1. `tags`: catálogo simple (id, slug, name, created_at) — sin
--      `active`/seo/`display_order` a propósito: es deliberadamente más
--      simple que `categories`, no hay CRUD de tags todavía (fuera de
--      alcance), solo las 8 etiquetas semilla asignables desde el
--      formulario de camiseta.
--   2. `tshirt_tags`: tabla puente many-to-many, mismo patrón que
--      `tshirt_categories`/`tshirt_genders` (ver
--      20260729000000_tshirt_categories_genders_many_to_many.sql).
--
-- No incluido a propósito:
--   - Sin backfill: es una relación nueva, no reemplaza ninguna columna
--     legacy de `tshirt` (a diferencia de categorías/géneros, que sí
--     reemplazaron columnas escalares existentes).
--   - Sin CRUD de tags (crear/editar/eliminar etiquetas) — solo lectura
--     y asignación a camisetas.
-- ============================================================

BEGIN;

CREATE TABLE IF NOT EXISTS public.tags (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug       TEXT NOT NULL UNIQUE,
  name       TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.tags (slug, name) VALUES
  ('city',       'City'),
  ('summer',     'Summer'),
  ('quotes',     'Quotes'),
  ('streetwear', 'Streetwear'),
  ('vintage',    'Vintage'),
  ('minimal',    'Minimal'),
  ('lifestyle',  'Lifestyle'),
  ('graffiti',   'Graffiti')
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.tags ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tags' AND policyname = 'anyone can view tags'
  ) THEN
    CREATE POLICY "anyone can view tags"
      ON public.tags FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tags' AND policyname = 'only admin manages tags'
  ) THEN
    CREATE POLICY "only admin manages tags"
      ON public.tags FOR ALL
      USING (public.is_admin());
  END IF;
END $$;


CREATE TABLE IF NOT EXISTS public.tshirt_tags (
  tshirt_id UUID NOT NULL REFERENCES public.tshirt(id) ON DELETE CASCADE,
  tag_id    UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (tshirt_id, tag_id)
);

CREATE INDEX IF NOT EXISTS tshirt_tags_tag_id_idx ON public.tshirt_tags (tag_id);

ALTER TABLE public.tshirt_tags ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tshirt_tags' AND policyname = 'anyone can view tshirt_tags'
  ) THEN
    CREATE POLICY "anyone can view tshirt_tags"
      ON public.tshirt_tags FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tshirt_tags' AND policyname = 'only admin manages tshirt_tags'
  ) THEN
    CREATE POLICY "only admin manages tshirt_tags"
      ON public.tshirt_tags FOR ALL
      USING (public.is_admin());
  END IF;
END $$;

COMMIT;
