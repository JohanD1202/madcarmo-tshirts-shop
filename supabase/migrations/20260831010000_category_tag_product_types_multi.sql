-- ============================================================
-- Migration: Colecciones/Etiquetas — selección múltiple de tipo de
-- producto (elimina "Ambas")
-- ============================================================
-- Contexto:
--   `categories.product_type`/`tags.product_type` son hoy una única
--   columna TEXT con CHECK ('tshirt', 'cap', 'both', 'combo') — selección
--   única (ver 20260828000000_categories_product_type.sql,
--   20260828000001_tags_product_type_and_active.sql,
--   20260830000000_combo_gender_categories_tags.sql). El negocio pidió
--   eliminar por completo la opción "Ambas" y reemplazar la selección
--   única por selección MÚLTIPLE real entre Camisetas/Gorras/Combos — así
--   una colección puede aplicar, por ejemplo, a "Camisetas + Combos" sin
--   aplicar también a Gorras, algo que 'both' (fijo en "camisetas y
--   gorras") nunca pudo expresar.
--
--   Se reemplaza la columna única por tablas puente `category_product_types`/
--   `tag_product_types` (una fila por tipo de producto habilitado) — mismo
--   criterio relacional que el resto del esquema (combo_categories,
--   combo_sizes, cap_categories...) en vez de un array `TEXT[]`.
--
-- Alcance:
--   1. `category_product_types` (category_id, product_type) /
--      `tag_product_types` (tag_id, product_type): tablas puente nuevas,
--      PK compuesta, CHECK product_type IN ('tshirt', 'cap', 'combo') —
--      YA NO INCLUYE 'both': con selección múltiple real, "ambas" se
--      expresa como dos filas (tshirt + cap), no como un tercer valor
--      especial. ON DELETE CASCADE hacia categories/tags. RLS "anyone can
--      view" / "only admin manages", mismo patrón que combo_categories/
--      combo_tags.
--   2. Backfill uno-a-uno de cada valor antiguo a su equivalente nuevo,
--      SIN perder alcance para ninguna colección/etiqueta existente:
--        - 'tshirt' -> una fila ('tshirt')
--        - 'cap'    -> una fila ('cap')
--        - 'combo'  -> una fila ('combo')
--        - 'both'   -> DOS filas ('tshirt') Y ('cap') — la equivalencia
--          exacta de lo que 'both' significaba hasta ahora (nunca incluyó
--          Combos), así ninguna colección/etiqueta marcada "Ambas" pierde
--          alcance sobre camisetas o gorras al migrar.
--   3. `categories.product_type`/`tags.product_type` se eliminan: ya no
--      son la fuente de verdad, quedan completamente reemplazadas por las
--      tablas puente. Sus CHECK respectivos se eliminan con la columna.
--
-- No incluido a propósito:
--   - Sin mínimo de filas forzado en el esquema ("al menos un tipo de
--     producto" sigue siendo una regla de aplicación, mismo criterio que
--     ya usa category_ids en tags/tshirt_categories: un formulario de
--     creación no puede depender de un CHECK que exija filas relacionadas
--     antes de que la fila principal exista).
--   - No se toca `category_tags` (agnóstica de tipo de producto, sigue
--     vinculando category_id + tag_id sin cambios), ni `tshirt_categories`,
--     `tshirt_tags`, `cap_categories`, `cap_tags`, `combo_categories`,
--     `combo_tags` — ninguna asignación de colección/etiqueta a un
--     producto puntual se pierde ni se recalcula, solo cambia cómo se
--     declara a QUÉ TIPOS de producto aplica la colección/etiqueta en sí.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. category_product_types
-- ------------------------------------------------------------
CREATE TABLE public.category_product_types (
  category_id   UUID NOT NULL REFERENCES public.categories(id) ON DELETE CASCADE,
  product_type  TEXT NOT NULL CHECK (product_type IN ('tshirt', 'cap', 'combo')),
  PRIMARY KEY (category_id, product_type)
);

COMMENT ON TABLE public.category_product_types IS 'Tipo(s) de producto al que aplica cada colección (Camisetas/Gorras/Combos, selección múltiple real — reemplaza a la antigua columna categories.product_type y a su valor "both"). Obligatoria a nivel de aplicación (mínimo 1), no de esquema.';

-- Backfill: 'both' se expande a dos filas (tshirt + cap); el resto de
-- valores pasa a una única fila con el mismo valor.
INSERT INTO public.category_product_types (category_id, product_type)
SELECT id, 'tshirt' FROM public.categories WHERE product_type IN ('tshirt', 'both');

INSERT INTO public.category_product_types (category_id, product_type)
SELECT id, 'cap' FROM public.categories WHERE product_type IN ('cap', 'both');

INSERT INTO public.category_product_types (category_id, product_type)
SELECT id, 'combo' FROM public.categories WHERE product_type = 'combo';

ALTER TABLE public.categories
  DROP COLUMN product_type;

ALTER TABLE public.category_product_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view category_product_types"
  ON public.category_product_types FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages category_product_types"
  ON public.category_product_types FOR ALL
  USING (public.is_admin());


-- ------------------------------------------------------------
-- 2. tag_product_types
-- ------------------------------------------------------------
CREATE TABLE public.tag_product_types (
  tag_id        UUID NOT NULL REFERENCES public.tags(id) ON DELETE CASCADE,
  product_type  TEXT NOT NULL CHECK (product_type IN ('tshirt', 'cap', 'combo')),
  PRIMARY KEY (tag_id, product_type)
);

COMMENT ON TABLE public.tag_product_types IS 'Tipo(s) de producto al que aplica cada etiqueta (Camisetas/Gorras/Combos, selección múltiple real — reemplaza a la antigua columna tags.product_type y a su valor "both"). Determina qué colecciones se ofrecen para asociar. Obligatoria a nivel de aplicación (mínimo 1), no de esquema.';

INSERT INTO public.tag_product_types (tag_id, product_type)
SELECT id, 'tshirt' FROM public.tags WHERE product_type IN ('tshirt', 'both');

INSERT INTO public.tag_product_types (tag_id, product_type)
SELECT id, 'cap' FROM public.tags WHERE product_type IN ('cap', 'both');

INSERT INTO public.tag_product_types (tag_id, product_type)
SELECT id, 'combo' FROM public.tags WHERE product_type = 'combo';

ALTER TABLE public.tags
  DROP COLUMN product_type;

ALTER TABLE public.tag_product_types ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view tag_product_types"
  ON public.tag_product_types FOR SELECT
  USING (TRUE);

CREATE POLICY "only admin manages tag_product_types"
  ON public.tag_product_types FOR ALL
  USING (public.is_admin());

COMMIT;
