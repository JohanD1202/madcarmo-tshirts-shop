-- ============================================================
-- Migration: género obligatorio + colección obligatoria + etiquetas
-- opcionales para Combos
-- ============================================================
-- Contexto:
--   20260829000000_combos.sql (ya ejecutada) creó `combo` a propósito SIN
--   género ni colección — el alcance de esa migración era únicamente la
--   estructura base (producto + referencia + relación con camisetas/gorras
--   + imágenes), dejando explícitamente fuera "Categorías/Etiquetas...
--   para Combos" para una tarea posterior. Esa tarea es esta: el panel de
--   Admin de Combos ahora exige género y colección obligatorios (mismo
--   requisito que ya tienen Camisetas y Gorras), con etiquetas opcionales.
--
--   Antes de escribir esto se revisó cómo resolvieron exactamente el mismo
--   problema Camisetas y, más recientemente, Gorras:
--     - Género: `cap.gender_id` es una FK NOT NULL directa a
--       public.genders (20260827000000_caps_product_type.sql) — selección
--       única y obligatoria a nivel de esquema. `combo` sigue ese mismo
--       patrón (no el de tshirt_genders, que es many-to-many): el negocio
--       pidió "UN género" para Combos, igual que pidió "UN género" para
--       Gorras en su momento.
--     - Colección: `cap_categories`/`cap_tags`
--       (20260828000003_cap_categories_and_tags.sql) son tablas puente
--       many-to-many hacia las MISMAS `categories`/`tags` que ya usa
--       Camisetas — la obligatoriedad de "al menos una colección" se
--       exige en la capa de aplicación (formulario + Server Action), no
--       con un mínimo de filas forzado en la base de datos, exactamente
--       igual que ya hace tshirt_categories. `combo` sigue ese mismo
--       patrón con `combo_categories`/`combo_tags`.
--     - `categories.product_type`/`tags.product_type`
--       (20260828000000/20260828000001) determinan qué colecciones/
--       etiquetas se ofrecen para cada tipo de producto ('tshirt', 'cap' o
--       'both'). Para que "la colección seleccionable respete el tipo de
--       producto correspondiente a Combos" (requisito de esta tarea) hace
--       falta un valor de product_type propio para Combos — sin este
--       cambio, ninguna colección existente podría marcarse válida para
--       Combos y el selector del formulario quedaría siempre vacío.
--
-- Alcance:
--   1. `combo.gender_id`: UUID NOT NULL REFERENCES genders(id) ON DELETE
--      RESTRICT. Sin DEFAULT y sin backfill: `combo` fue creada vacía por
--      20260829000000 y, al no existir todavía ningún CRUD de Admin para
--      Combos antes de esta tarea, no hay (ni puede haber) ninguna fila
--      real que backfillear — un NOT NULL sin DEFAULT sobre una tabla
--      vacía es seguro y es exactamente el mismo criterio que ya usó
--      cap.gender_id en su propia migración de creación. Si por cualquier
--      motivo llegara a existir alguna fila en el momento de ejecutar esta
--      migración, el ALTER fallará de forma segura (nunca corrompe datos)
--      en vez de dejar una columna con NULLs — revisar y resolver esas
--      filas antes de reintentar.
--   2. `combo_categories` / `combo_tags`: mismo patrón exacto que
--      `cap_categories`/`cap_tags` — tablas puente, PK compuesta, ON
--      DELETE CASCADE en ambos lados, RLS "anyone can view" / "only admin
--      manages". Reutilizan las MISMAS `categories`/`tags` que ya usan
--      Camisetas y Gorras, sin duplicar catálogo.
--   3. `categories.product_type` / `tags.product_type`: se agrega 'combo'
--      como cuarto valor válido en ambos CHECK (antes: 'tshirt', 'cap',
--      'both'). 'both' NO cambia de significado (sigue siendo
--      exclusivamente "camisetas y gorras", ninguna colección/etiqueta
--      existente gana Combos retroactivamente por estar marcada 'both') —
--      una colección/etiqueta debe marcarse explícitamente 'combo' para
--      quedar disponible al crear/editar un Combo, mismo criterio que ya
--      se usó cuando Gorras sumó colecciones (ninguna colección existente
--      se reclasificó sola).
--
-- No incluido a propósito:
--   - No se backfillea ninguna fila de `combo`, `combo_categories` ni
--     `combo_tags`: no existe ninguna todavía.
--   - No se reclasifica ninguna colección/etiqueta existente a 'combo':
--     el admin debe elegirlo explícitamente por cada una que corresponda,
--     igual que se hizo para 'cap'.
--   - No se toca `tshirt`, `tshirt_categories`, `tshirt_tags`, `cap`,
--     `cap_categories`, `cap_tags`, `category_tags` ni ninguna fila
--     existente de `categories`/`tags`.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. combo.gender_id
-- ------------------------------------------------------------
ALTER TABLE public.combo
  ADD COLUMN gender_id UUID NOT NULL REFERENCES public.genders(id) ON DELETE RESTRICT;

CREATE INDEX combo_gender_id_idx ON public.combo (gender_id);

COMMENT ON COLUMN public.combo.gender_id IS 'Género obligatorio del Combo (FK a public.genders, la misma tabla que usan tshirt_genders/cap.gender_id — no duplicada). Selección única, igual criterio que cap.gender_id. ON DELETE RESTRICT: un género con Combos asociados no se puede borrar.';

-- ------------------------------------------------------------
-- 2. combo_categories / combo_tags
-- ------------------------------------------------------------
CREATE TABLE public.combo_categories (
  combo_id    UUID NOT NULL REFERENCES public.combo(id) ON DELETE CASCADE,
  category_id UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  PRIMARY KEY (combo_id, category_id)
);

CREATE INDEX combo_categories_category_id_idx ON public.combo_categories (category_id);

CREATE TABLE public.combo_tags (
  combo_id UUID NOT NULL REFERENCES public.combo(id) ON DELETE CASCADE,
  tag_id   UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  PRIMARY KEY (combo_id, tag_id)
);

CREATE INDEX combo_tags_tag_id_idx ON public.combo_tags (tag_id);

COMMENT ON TABLE public.combo_categories IS 'Colección(es) de un Combo. Obligatoria a nivel de aplicación (mismo criterio que tshirt_categories/cap_categories), no de esquema.';
COMMENT ON TABLE public.combo_tags IS 'Etiqueta(s) opcionales de un Combo. Mismo patrón que tshirt_tags/cap_tags.';

ALTER TABLE public.combo_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.combo_tags       ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view combo_categories"
  ON public.combo_categories FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages combo_categories"
  ON public.combo_categories FOR ALL
  USING (public.is_admin());

CREATE POLICY "anyone can view combo_tags"
  ON public.combo_tags FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages combo_tags"
  ON public.combo_tags FOR ALL
  USING (public.is_admin());

-- ------------------------------------------------------------
-- 3. categories.product_type / tags.product_type: + 'combo'
-- ------------------------------------------------------------
ALTER TABLE public.categories
  DROP CONSTRAINT IF EXISTS categories_product_type_check;

ALTER TABLE public.categories
  ADD CONSTRAINT categories_product_type_check CHECK (product_type IN ('tshirt', 'cap', 'both', 'combo'));

ALTER TABLE public.tags
  DROP CONSTRAINT IF EXISTS tags_product_type_check;

ALTER TABLE public.tags
  ADD CONSTRAINT tags_product_type_check CHECK (product_type IN ('tshirt', 'cap', 'both', 'combo'));

COMMENT ON COLUMN public.categories.product_type IS 'Tipo(s) de producto al que aplica esta colección: tshirt, cap, both (tshirt+cap) o combo. Selección única y obligatoria en el formulario de Admin. DEFAULT ''tshirt'' solo para backfill seguro de colecciones existentes.';
COMMENT ON COLUMN public.tags.product_type IS 'Tipo(s) de producto al que aplica esta etiqueta: tshirt, cap, both (tshirt+cap) o combo. Selección única y obligatoria en el formulario de Admin; determina qué colecciones se ofrecen para asociar.';

COMMIT;
