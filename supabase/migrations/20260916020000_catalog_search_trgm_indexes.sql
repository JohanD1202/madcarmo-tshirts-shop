-- ============================================================
-- Migration: índices GIN trigram para la búsqueda por nombre/referencia del
-- catálogo (camisetas, gorras, Combos)
-- ============================================================
-- Contexto (auditoría de rendimiento de consultas, fase "sin caché"):
--   buildNameOrReferenceFilter (repetida en tshirts_datasource_impl.ts,
--   caps_datasource_impl.ts, combos_datasource_impl.ts) arma
--   `name.ilike.%term%,reference.ilike.%term%` — mismo patrón de comodín a
--   la IZQUIERDA que orders (ver 20260916010000_orders_search_trgm_indexes.sql),
--   usado tanto por el buscador de cada listado de Admin (/admin/camisetas,
--   /admin/gorras, /admin/combos) como por el buscador público
--   (searchTitleSuggestions/getPublicTshirtsPage con `search`, ver
--   lib/services/search_service.ts). Un ILIKE con comodín inicial no puede
--   usar el índice UNIQUE ya existente sobre `reference` (solo sirve para
--   igualdad/prefijo) ni ninguno de los índices btree ya creados sobre
--   estas tablas — cada búsqueda fuerza un sequential scan de tshirt/cap/
--   combo completo. Esto es exactamente el escenario que empeora cuando el
--   catálogo pase de los productos actuales a cientos de productos.
--
--   Un índice por columna (no uno combinado) por el mismo motivo que en
--   orders: `.or()` arma dos condiciones separadas y el planner combina
--   índices de una sola columna cada uno bajo un OR (bitmap OR).
--
--   100% aditivo: no cambia ninguna consulta, función, política RLS ni
--   dato. Solo agrega índices que el planner puede usar o no.
-- ============================================================

BEGIN;

-- pg_trgm ya habilitada por 20260916010000_orders_search_trgm_indexes.sql,
-- pero IF NOT EXISTS la deja segura de aplicar sola / fuera de orden.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS tshirt_name_trgm_idx ON public.tshirt USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS tshirt_reference_trgm_idx ON public.tshirt USING gin (reference gin_trgm_ops);

CREATE INDEX IF NOT EXISTS cap_name_trgm_idx ON public.cap USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS cap_reference_trgm_idx ON public.cap USING gin (reference gin_trgm_ops);

CREATE INDEX IF NOT EXISTS combo_name_trgm_idx ON public.combo USING gin (name gin_trgm_ops);
CREATE INDEX IF NOT EXISTS combo_reference_trgm_idx ON public.combo USING gin (reference gin_trgm_ops);

COMMIT;
