-- ============================================================
-- Migration: SEO automático para camisetas y categorías
-- ============================================================
-- Contexto:
--   El admin no debe encargarse de SEO manualmente. El sistema genera
--   slug/meta_title/meta_description desde `name` por defecto, y solo deja
--   de hacerlo para una fila puntual si el admin edita esos campos a mano
--   desde el panel "Modificar SEO" (ver lib/services/tshirts_service.ts y
--   lib/services/categories_service.ts).
--
-- Alcance:
--   1. `tshirt` no tenía meta_title/meta_description (solo `categories` los
--      tenía, desde 20260727000001). Se agregan aquí, nullable igual que en
--      categories.
--   2. `seo_auto` en ambas tablas: TRUE = el service regenera slug/meta en
--      cada UPDATE que cambie `name`. FALSE = el admin ya personalizó SEO
--      para esa fila; el service nunca vuelve a sobrescribirlo.
--      DEFAULT TRUE porque "SEO Automático" está activado por defecto.
--   3. Backfill de tshirt.meta_title/meta_description (antes no existían) y
--      de categories.meta_title/meta_description (ya existían pero muchas
--      quedaron NULL porque el admin nunca las llenó) con el mismo texto
--      que generaría lib/seo/seo_generator.ts, para que ninguna fila
--      arranque con SEO vacío mientras seo_auto sigue en TRUE.
--
-- No incluido a propósito:
--   - No se toca ninguna migración anterior.
--   - No se cambia el slug de ninguna fila existente (ya es único y válido).
-- ============================================================

BEGIN;

ALTER TABLE public.tshirt
  ADD COLUMN meta_title       TEXT,
  ADD COLUMN meta_description TEXT,
  ADD COLUMN seo_auto         BOOLEAN NOT NULL DEFAULT TRUE;

ALTER TABLE public.categories
  ADD COLUMN seo_auto BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN public.tshirt.meta_title IS 'Título SEO. Autogenerado desde name mientras seo_auto = TRUE (ver tshirts_service.ts).';
COMMENT ON COLUMN public.tshirt.meta_description IS 'Descripción SEO. Autogenerada desde name mientras seo_auto = TRUE (ver tshirts_service.ts).';
COMMENT ON COLUMN public.tshirt.seo_auto IS 'Si es TRUE, slug/meta_title/meta_description se regeneran automáticamente desde name en cada UPDATE. Se pone en FALSE la primera vez que el admin edita manualmente cualquiera de esos campos desde el panel "Modificar SEO", y ya no se vuelve a sobrescribir.';
COMMENT ON COLUMN public.categories.seo_auto IS 'Mismo contrato que tshirt.seo_auto (ver categories_service.ts).';

UPDATE public.tshirt
SET meta_title = 'Camiseta ' || name,
    meta_description = name || ': camiseta oversized original de Madcarmo, diseño único y envío a toda Colombia.'
WHERE meta_title IS NULL;

UPDATE public.categories
SET meta_title = 'Camisetas de ' || name,
    meta_description = 'Descubre las camisetas de ' || name || ' en Madcarmo: diseños únicos, oversized y streetwear auténtico.'
WHERE meta_title IS NULL;

COMMIT;
