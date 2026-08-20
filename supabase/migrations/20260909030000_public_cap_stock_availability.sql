-- ============================================================
-- Migration: disponibilidad pública de stock de gorras (Fase 4A)
-- ============================================================
-- Contexto:
--   Mismo patrón exacto que get_tshirt_variant_availability (Fase 3, ver
--   20260908000000_public_stock_availability.sql): lectura pública
--   mínima, nunca expone on_hand/reserved de cap_variant_stock (RLS
--   admin-only, sin cambios), solo available (= on_hand - reserved) y las
--   mismas dos banderas ya evaluadas server-side contra el MISMO umbral
--   (stock_reservation_settings.low_stock_threshold — un único origen de
--   verdad para camisetas y gorras, no un segundo umbral).
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_cap_variant_availability(p_variant_ids UUID[])
RETURNS TABLE (variant_id UUID, available INT, is_out_of_stock BOOLEAN, is_low_stock BOOLEAN)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT
    cvs.variant_id,
    (cvs.on_hand - cvs.reserved) AS available,
    (cvs.on_hand - cvs.reserved) <= 0 AS is_out_of_stock,
    (cvs.on_hand - cvs.reserved) > 0
      AND (cvs.on_hand - cvs.reserved) < (SELECT s.low_stock_threshold FROM public.stock_reservation_settings s WHERE s.id = 1)
      AS is_low_stock
  FROM public.cap_variant_stock cvs
  WHERE cvs.variant_id = ANY(p_variant_ids);
$$;

COMMENT ON FUNCTION public.get_cap_variant_availability IS 'Lectura pública mínima de disponibilidad por variante de gorra — copia exacta de get_tshirt_variant_availability, adaptada a cap_variant_stock. Nunca expone on_hand/reserved. Una variante sin fila en cap_variant_stock (no gestionada) simplemente no aparece en el resultado. Mismo umbral (stock_reservation_settings.low_stock_threshold) que la versión de camisetas.';

REVOKE ALL ON FUNCTION public.get_cap_variant_availability FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_cap_variant_availability TO anon, authenticated;

COMMIT;
