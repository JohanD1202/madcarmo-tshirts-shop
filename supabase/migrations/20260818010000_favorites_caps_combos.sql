-- ============================================================
-- Migration: Favoritos para Gorras y Combos
-- ============================================================
-- Contexto:
--   public.favorites (20260818000000_favorites.sql) nació exclusiva de
--   Camisetas: tshirt_id NOT NULL, FK directa a public.tshirt. Ahora
--   Favoritos debe soportar los tres tipos de producto (mismo criterio que
--   productType en types/cart.ts: 'tshirt' | 'cap' | 'combo').
--
--   Se agregan dos columnas NULLABLE (cap_id, combo_id) en vez de migrar a
--   un esquema polimórfico (product_type + product_id): así se conserva una
--   FK real por tipo (ON DELETE CASCADE hacia cap/combo, mismo motivo que
--   tshirt_id ya lo hace) sin arriesgar integridad referencial. tshirt_id
--   pasa a ser NULLABLE porque ahora una fila de favorites representa
--   exactamente UNO de los tres productos, nunca los tres a la vez — eso lo
--   impone el CHECK de abajo (num_nonnulls = 1), no la aplicación.
--
--   UNIQUE (profile_id, cap_id) / (profile_id, combo_id): mismo criterio que
--   el UNIQUE (profile_id, tshirt_id) ya existente — impide duplicados y
--   habilita upsert con ignoreDuplicates. Postgres no coacciona NULLs en una
--   UNIQUE constraint (cada NULL se trata como distinto), así que las filas
--   de otro tipo de producto (con esta columna en NULL) nunca chocan entre
--   sí, igual que ya pasa hoy con tshirt_id NULL en estas dos columnas.
-- ============================================================

BEGIN;

ALTER TABLE public.favorites
  ALTER COLUMN tshirt_id DROP NOT NULL,
  ADD COLUMN cap_id UUID REFERENCES public.cap(id) ON DELETE CASCADE,
  ADD COLUMN combo_id UUID REFERENCES public.combo(id) ON DELETE CASCADE;

ALTER TABLE public.favorites
  ADD CONSTRAINT favorites_exactly_one_product
  CHECK (num_nonnulls(tshirt_id, cap_id, combo_id) = 1);

ALTER TABLE public.favorites
  ADD CONSTRAINT favorites_profile_cap_unique UNIQUE (profile_id, cap_id);

ALTER TABLE public.favorites
  ADD CONSTRAINT favorites_profile_combo_unique UNIQUE (profile_id, combo_id);

CREATE INDEX ON public.favorites (cap_id);
CREATE INDEX ON public.favorites (combo_id);

COMMENT ON TABLE public.favorites IS 'Productos (camiseta, gorra o combo) que un usuario marcó como favoritos (sección "Mis Favoritos" de Mi Cuenta). Cada fila representa exactamente uno de los tres — ver CHECK favorites_exactly_one_product — nunca más de uno a la vez. UNIQUE por (profile_id, *_id) impide duplicados; ON DELETE CASCADE en las tres FK de producto para que borrar una camiseta/gorra/combo limpie sus favoritos automáticamente.';

COMMIT;
