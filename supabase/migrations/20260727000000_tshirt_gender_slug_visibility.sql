-- ============================================================
-- Migration: tshirt — género, slug SEO y visibilidad individual
-- ============================================================
-- Contexto:
--   Preparación del catálogo para crecer por encima de 100 camisetas
--   (panel administrativo). Puramente aditiva sobre `tshirt` (tabla ya
--   existente como drift, igual que `categories` antes de la migración de
--   checkout — aquí tampoco se recrea, solo se altera).
--
-- Alcance:
--   1. `gender`: columna de audiencia (Hombre/Mujer/Niños/Unisex). Es una
--      COLUMNA, no una tabla ni una categoría — el negocio pidió
--      explícitamente que género y categoría (Anime, Rock, Weed Urbano...)
--      sean conceptos independientes. NOT NULL con DEFAULT 'unisex': toda
--      camiseta nueva debe clasificarse, y las camisetas ya existentes
--      quedan backfillenadas automáticamente al valor por defecto sin
--      necesidad de un UPDATE separado ni de adivinar su género real.
--   2. `is_visible`: permite ocultar una camiseta puntual del storefront
--      sin borrarla ni depender de mover su categoría. Independiente del
--      estado de la categoría (`categories.active`, ver migración
--      20260727000001): la visibilidad efectiva en el storefront es
--      `is_visible = true AND categories.active = true`, calculada en la
--      capa de servicio — nunca se sobrescribe `is_visible` en cascada al
--      des/activar una categoría, para no perder qué camisetas estaban
--      ocultas manualmente por otro motivo.
--   3. `slug`: URL amigable pública (`/producto/<slug>`) en vez de exponer
--      el UUID. Backfill determinístico desde `name` con `unaccent` +
--      sufijo incremental (-2, -3...) en caso de colisión, ejecutado fila
--      por fila dentro de la misma transacción (cada UPDATE es visible al
--      EXISTS de la siguiente iteración). El UUID interno no cambia ni se
--      expone menos: sigue siendo la PK usada por carrito, checkout,
--      order_items y el propio admin.
--
-- No incluido a propósito:
--   - No se recrea `tshirt` completa (sigue siendo drift, igual que antes).
--   - No se toca `tshirt_variants` ni `image`.
-- ============================================================

BEGIN;

-- unaccent: usado solo para generar slugs legibles ("café" -> "cafe").
-- Extensión estándar de contrib, se declara con IF NOT EXISTS por el mismo
-- motivo que uuid-ossp en la migración de checkout: que esta migración no
-- dependa silenciosamente de que ya esté habilitada.
CREATE EXTENSION IF NOT EXISTS "unaccent";

ALTER TABLE public.tshirt
  ADD COLUMN gender TEXT NOT NULL DEFAULT 'unisex'
    CHECK (gender IN ('hombre', 'mujer', 'niños', 'unisex')),
  ADD COLUMN is_visible BOOLEAN NOT NULL DEFAULT TRUE,
  ADD COLUMN slug TEXT;

COMMENT ON COLUMN public.tshirt.gender IS 'Audiencia del producto (Hombre/Mujer/Niños/Unisex). Independiente de category_id: el género nunca debe modelarse como categoría.';
COMMENT ON COLUMN public.tshirt.is_visible IS 'Visibilidad manual del producto individual. La visibilidad efectiva en el storefront también exige que su categoría esté activa (ver categories.active).';
COMMENT ON COLUMN public.tshirt.slug IS 'Slug único para /producto/<slug>. El UUID (id) sigue siendo la referencia interna (carrito, checkout, order_items, admin).';

-- Backfill determinístico: para cada camiseta existente, genera un slug a
-- partir de su nombre y resuelve colisiones con un sufijo numérico
-- incremental. Se recorre en orden de creación para que el backfill sea
-- reproducible.
DO $$
DECLARE
  rec RECORD;
  base_slug TEXT;
  candidate TEXT;
  suffix INT;
BEGIN
  FOR rec IN SELECT id, name FROM public.tshirt ORDER BY created_at, id LOOP
    base_slug := lower(regexp_replace(unaccent(trim(rec.name)), '[^a-zA-Z0-9]+', '-', 'g'));
    base_slug := trim(both '-' from base_slug);

    IF base_slug IS NULL OR base_slug = '' THEN
      base_slug := 'camiseta';
    END IF;

    candidate := base_slug;
    suffix := 1;

    WHILE EXISTS (SELECT 1 FROM public.tshirt WHERE slug = candidate) LOOP
      suffix := suffix + 1;
      candidate := base_slug || '-' || suffix;
    END LOOP;

    UPDATE public.tshirt SET slug = candidate WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE public.tshirt
  ALTER COLUMN slug SET NOT NULL,
  ADD CONSTRAINT tshirt_slug_key UNIQUE (slug);

-- Índices: category_id ya se usaba para el join con categories pero nunca
-- tuvo índice propio; gender e is_visible son los filtros que el admin y
-- el storefront van a ejecutar constantemente a medida que crece el
-- catálogo.
CREATE INDEX IF NOT EXISTS tshirt_category_id_idx ON public.tshirt (category_id);
CREATE INDEX IF NOT EXISTS tshirt_gender_idx      ON public.tshirt (gender);
CREATE INDEX IF NOT EXISTS tshirt_is_visible_idx  ON public.tshirt (is_visible);

COMMIT;
