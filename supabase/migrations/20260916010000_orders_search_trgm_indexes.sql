-- ============================================================
-- Migration: índices GIN trigram para el buscador de Admin -> Pedidos
-- ============================================================
-- Contexto (auditoría de rendimiento de consultas, fase "sin caché"):
--   getAdminOrdersPage (lib/services/orders_service.ts, buildOrdersSearchFilter)
--   busca con `ILIKE '%term%'` (comodín a la IZQUIERDA) sobre 4 columnas de
--   `orders` a la vez: reference, customer_name, customer_document,
--   customer_phone. Un ILIKE con comodín inicial no puede usar un índice
--   btree normal (ni siquiera el UNIQUE existente sobre `reference`, que
--   solo sirve para igualdad/prefijo) — cada búsqueda de admin fuerza un
--   sequential scan completo de `orders`, y como la consulta pide
--   `{ count: 'exact' }` para la paginación, ese scan se paga completo
--   aunque solo se rendericen 20 filas. Esto empeora linealmente con la
--   cantidad de pedidos.
--
--   pg_trgm (extensión estándar de Postgres/Supabase) permite un índice GIN
--   que SÍ acelera ILIKE '%term%' con comodín en cualquier posición. Se
--   agrega un índice por columna (no uno solo combinado) porque
--   buildOrdersSearchFilter arma un OR entre las 4 columnas por separado
--   (`.or()` de PostgREST), y el planner de Postgres solo puede combinar
--   varios índices de una sola columna cada uno bajo un OR (bitmap OR) — un
--   único índice multi-columna no serviría para ese patrón de consulta.
--
--   100% aditivo: no cambia ninguna consulta, ninguna función, ninguna
--   política RLS, ningún dato. Solo agrega índices que el planner puede
--   usar o no — el resultado de toda consulta existente es idéntico, solo
--   potencialmente más rápido.
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_trgm;

CREATE INDEX IF NOT EXISTS orders_reference_trgm_idx
  ON public.orders USING gin (reference gin_trgm_ops);

CREATE INDEX IF NOT EXISTS orders_customer_name_trgm_idx
  ON public.orders USING gin (customer_name gin_trgm_ops);

CREATE INDEX IF NOT EXISTS orders_customer_document_trgm_idx
  ON public.orders USING gin (customer_document gin_trgm_ops);

CREATE INDEX IF NOT EXISTS orders_customer_phone_trgm_idx
  ON public.orders USING gin (customer_phone gin_trgm_ops);

COMMIT;
