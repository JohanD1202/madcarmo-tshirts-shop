-- ============================================================
-- Migration: disponibilidad pública de stock (Fase 3)
-- ============================================================
-- Contexto:
--   Fase 3 necesita mostrarle al cliente disponibilidad REAL por variante
--   (detalle de producto, carrito, checkout) — "Solo queda X en stock",
--   una barra visual, "Últimas unidades". Eso choca con el diseño de Fase 1:
--   tshirt_variant_stock tiene RLS activado con una única policy de
--   SELECT, restringida a admin (is_admin()) — a propósito, para no
--   exponer on_hand/reserved a cualquiera. Esta migración NO relaja esa
--   policy ni toca tshirt_variant_stock: agrega una función
--   SECURITY DEFINER de solo lectura que expone ÚNICAMENTE lo que el
--   cliente necesita (available, y dos banderas ya evaluadas
--   server-side), nunca on_hand/reserved crudos — mismo patrón ya
--   establecido en este proyecto para "lectura pública mínima de algo
--   protegido" (get_wompi_payment_attempt_status, get_order_tracking,
--   get_shipping_rate).
--
-- Alcance:
--   1. stock_reservation_settings gana `low_stock_threshold` — el umbral
--      configurable de "últimas unidades" pedido en la especificación
--      ("el umbral NO debe quedar hardcodeado"). Se agrega a la tabla
--      singleton YA EXISTENTE de Fase 1 (en vez de crear una tabla nueva):
--      es exactamente el mismo tipo de configuración (un ajuste de stock,
--      un único valor global) que reservation_minutes, así que no hay
--      razón para duplicar el patrón singleton en una segunda tabla. El
--      valor crudo del umbral NUNCA se expone al cliente (ver función de
--      abajo, que solo devuelve un booleano ya evaluado) — solo Admin
--      puede leerlo (misma policy "admin can view" ya existente en esa
--      tabla, sin cambios).
--   2. get_tshirt_variant_availability(variant_ids UUID[]): única función
--      nueva. Devuelve, por cada variante GESTIONADA (con fila en
--      tshirt_variant_stock) del arreglo recibido: available (= on_hand -
--      reserved), is_out_of_stock (available <= 0), is_low_stock
--      (0 < available < low_stock_threshold). Las variantes NO
--      gestionadas simplemente no aparecen en el resultado — el cliente
--      interpreta "ausente" como disponibilidad ilimitada (mismo
--      contrato que ya usa reserve_tshirt_variant_stock internamente),
--      preservando el comportamiento actual para todo lo que todavía no
--      tiene stock real cargado.
--
-- No incluido a propósito:
--   - Ningún cambio a tshirt_variant_stock, sus policies, ni a ninguna
--     función de Fase 1 (reserve_tshirt_variant_stock,
--     transition_stock_reservation, release_expired_stock_reservations)
--     ni de Fase 2 (admin_set_tshirt_variant_stock).
--   - Ningún GRANT nuevo sobre tshirt_variant_stock: la única puerta de
--     lectura pública es esta función, que decide explícitamente qué
--     columnas expone.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. stock_reservation_settings: + low_stock_threshold
-- ============================================================
ALTER TABLE public.stock_reservation_settings
  ADD COLUMN low_stock_threshold INT NOT NULL DEFAULT 5 CHECK (low_stock_threshold >= 0);

COMMENT ON COLUMN public.stock_reservation_settings.low_stock_threshold IS 'Umbral de "últimas unidades": una variante gestionada con 0 < available < low_stock_threshold se marca is_low_stock=true (ver get_tshirt_variant_availability). Único origen de este valor — nunca hardcodeado en el cliente ni en otra función. El valor crudo nunca se expone al storefront, solo el booleano ya evaluado.';


-- ============================================================
-- 2. get_tshirt_variant_availability — lectura pública mínima
-- ============================================================
CREATE OR REPLACE FUNCTION public.get_tshirt_variant_availability(p_variant_ids UUID[])
RETURNS TABLE (variant_id UUID, available INT, is_out_of_stock BOOLEAN, is_low_stock BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    tvs.variant_id,
    (tvs.on_hand - tvs.reserved) AS available,
    (tvs.on_hand - tvs.reserved) <= 0 AS is_out_of_stock,
    (tvs.on_hand - tvs.reserved) > 0
      AND (tvs.on_hand - tvs.reserved) < (SELECT s.low_stock_threshold FROM public.stock_reservation_settings s WHERE s.id = 1)
      AS is_low_stock
  FROM public.tshirt_variant_stock tvs
  WHERE tvs.variant_id = ANY(p_variant_ids);
$$;

COMMENT ON FUNCTION public.get_tshirt_variant_availability IS 'Lectura pública mínima de disponibilidad por variante de camiseta — nunca expone on_hand/reserved, solo available (= on_hand - reserved) y dos banderas ya evaluadas server-side contra low_stock_threshold. Una variante sin fila en tshirt_variant_stock (no gestionada) simplemente no aparece en el resultado: el llamador debe tratar "ausente" como disponibilidad ilimitada, igual que reserve_tshirt_variant_stock. Usada por el storefront (detalle de producto, carrito, checkout) — nunca por Admin -> Stock, que sigue leyendo la vista admin_tshirt_variant_stock (con on_hand/reserved reales, protegida por RLS).';

REVOKE ALL ON FUNCTION public.get_tshirt_variant_availability FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_tshirt_variant_availability TO anon, authenticated;

COMMIT;
