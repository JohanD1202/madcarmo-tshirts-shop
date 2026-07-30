-- ============================================================
-- Migration: categorías y géneros multi-selección (many-to-many)
-- ============================================================
-- Contexto:
--   El panel admin pasa de asignar UNA categoría y UN género por
--   camiseta a permitir VARIAS de cada una, con una UI de chips/tags
--   seleccionables. Esto exige que ambas relaciones dejen de ser
--   columnas escalares en `tshirt` y pasen a tablas puente.
--
-- Alcance:
--   1. `genders`: nueva tabla de catálogo (antes `gender` era una
--      columna TEXT con CHECK, sin tabla — ver comentario en
--      20260727000000_tshirt_gender_slug_visibility.sql sobre por qué
--      el negocio pidió que género NO fuera una tabla/categoría. Esa
--      decisión era sobre no CONFUNDIR género con categoría de
--      producto (Anime, Rock, Weed Urbano...), no sobre impedir
--      selección múltiple — siguen siendo conceptos independientes,
--      cada uno en su propia tabla puente, sin relación entre sí).
--   2. `tshirt_categories` / `tshirt_genders`: tablas puente many-to-many
--      entre `tshirt` y `categories`/`genders` respectivamente.
--   3. Backfill: cada camiseta existente conserva exactamente su
--      categoría y género actuales como única fila en la tabla puente
--      correspondiente — no se pierde ni se infiere nada.
--   4. Se eliminan `tshirt.category_id` y `tshirt.gender` en la misma
--      migración (no se mantiene un período de columnas duplicadas):
--      dado que el código de aplicación debe migrar junto con el
--      esquema de todas formas (ambas columnas eran NOT NULL/requeridas
--      en el flujo de creación), mantenerlas en paralelo solo
--      agregaría una segunda fuente de verdad que sincronizar a mano.
--
-- No incluido a propósito:
--   - `promotion_products.category_id` (tabla y columna distintas, de
--     la migración de checkout) no se toca: sigue siendo el target
--     polimórfico de una promoción. Solo el código que resuelve "a qué
--     categorías pertenece esta camiseta" para heredar promociones
--     cambia (fuera de esta migración, en la capa de servicios).
-- ============================================================

BEGIN;

-- ============================================================
-- 1. GENDERS — catálogo de audiencias
-- ============================================================
CREATE TABLE IF NOT EXISTS public.genders (
  id            UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  slug          TEXT NOT NULL UNIQUE,
  name          TEXT NOT NULL,
  display_order INTEGER NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.genders (slug, name, display_order) VALUES
  ('hombre', 'Hombre', 1),
  ('mujer',  'Mujer',  2),
  ('niños',  'Niños',  3),
  ('unisex', 'Unisex', 4)
ON CONFLICT (slug) DO NOTHING;

ALTER TABLE public.genders ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'genders' AND policyname = 'anyone can view genders'
  ) THEN
    CREATE POLICY "anyone can view genders"
      ON public.genders FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'genders' AND policyname = 'only admin manages genders'
  ) THEN
    CREATE POLICY "only admin manages genders"
      ON public.genders FOR ALL
      USING (public.is_admin());
  END IF;
END $$;


-- ============================================================
-- 2. TABLAS PUENTE
-- ============================================================
CREATE TABLE IF NOT EXISTS public.tshirt_categories (
  tshirt_id   UUID NOT NULL REFERENCES public.tshirt(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  PRIMARY KEY (tshirt_id, category_id)
);

CREATE INDEX IF NOT EXISTS tshirt_categories_category_id_idx ON public.tshirt_categories (category_id);

CREATE TABLE IF NOT EXISTS public.tshirt_genders (
  tshirt_id UUID NOT NULL REFERENCES public.tshirt(id) ON DELETE CASCADE,
  gender_id UUID NOT NULL REFERENCES public.genders(id) ON DELETE CASCADE,
  PRIMARY KEY (tshirt_id, gender_id)
);

CREATE INDEX IF NOT EXISTS tshirt_genders_gender_id_idx ON public.tshirt_genders (gender_id);

ALTER TABLE public.tshirt_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tshirt_genders    ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tshirt_categories' AND policyname = 'anyone can view tshirt_categories'
  ) THEN
    CREATE POLICY "anyone can view tshirt_categories"
      ON public.tshirt_categories FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tshirt_categories' AND policyname = 'only admin manages tshirt_categories'
  ) THEN
    CREATE POLICY "only admin manages tshirt_categories"
      ON public.tshirt_categories FOR ALL
      USING (public.is_admin());
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tshirt_genders' AND policyname = 'anyone can view tshirt_genders'
  ) THEN
    CREATE POLICY "anyone can view tshirt_genders"
      ON public.tshirt_genders FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'tshirt_genders' AND policyname = 'only admin manages tshirt_genders'
  ) THEN
    CREATE POLICY "only admin manages tshirt_genders"
      ON public.tshirt_genders FOR ALL
      USING (public.is_admin());
  END IF;
END $$;


-- ============================================================
-- 3. BACKFILL desde las columnas escalares actuales
-- ============================================================
INSERT INTO public.tshirt_categories (tshirt_id, category_id)
SELECT id, category_id FROM public.tshirt WHERE category_id IS NOT NULL
ON CONFLICT DO NOTHING;

INSERT INTO public.tshirt_genders (tshirt_id, gender_id)
SELECT t.id, g.id
FROM public.tshirt t
JOIN public.genders g ON g.slug = t.gender
ON CONFLICT DO NOTHING;

-- Chequeo defensivo: aborta la migración completa (en vez de continuar
-- con el DROP COLUMN de abajo) si alguna camiseta quedó sin su
-- categoría/género backfillenado — mismo patrón que el chequeo de
-- orphan_count en 20260726150000_checkout_database_refactor.sql.
DO $$
DECLARE
  missing_categories INT;
  missing_genders INT;
BEGIN
  SELECT COUNT(*) INTO missing_categories
  FROM public.tshirt t
  WHERE t.category_id IS NOT NULL
    AND NOT EXISTS (SELECT 1 FROM public.tshirt_categories tc WHERE tc.tshirt_id = t.id);

  SELECT COUNT(*) INTO missing_genders
  FROM public.tshirt t
  WHERE NOT EXISTS (SELECT 1 FROM public.tshirt_genders tg WHERE tg.tshirt_id = t.id);

  IF missing_categories > 0 OR missing_genders > 0 THEN
    RAISE EXCEPTION 'Migración abortada: backfill incompleto (% categorías, % géneros faltantes)', missing_categories, missing_genders;
  END IF;
END $$;


-- ============================================================
-- 4. DROP de las columnas legacy (ya reemplazadas por las tablas puente)
-- ============================================================
ALTER TABLE public.tshirt
  DROP COLUMN category_id,
  DROP COLUMN gender;

COMMIT;
