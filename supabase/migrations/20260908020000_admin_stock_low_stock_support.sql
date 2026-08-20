-- ============================================================
-- Migration: soporte de "últimas unidades" en Admin -> Stock (Fase 3)
-- ============================================================
-- Contexto:
--   Especificación de Fase 3, sección 7: Admin -> Stock necesita un
--   filtro "Últimas unidades" y una forma de configurar el umbral
--   (low_stock_threshold, agregado a stock_reservation_settings en
--   20260908000000_public_stock_availability.sql). No se toca ninguna
--   tabla ni policy de Fase 1/2 — solo se extiende la vista de lectura
--   (agregando columnas al final, sin quitar/reordenar las existentes) y
--   se agrega una RPC de escritura nueva para el umbral, mismo patrón de
--   seguridad exacto que admin_set_tshirt_variant_stock
--   (SECURITY DEFINER + is_admin() validado adentro + GRANT solo a
--   authenticated) — no se crea ningún mecanismo de autorización nuevo.
--
-- Alcance:
--   1. admin_tshirt_variant_stock (CREATE OR REPLACE VIEW, mismas
--      columnas existentes + is_out_of_stock/is_low_stock al final):
--      calculadas igual que en get_tshirt_variant_availability (mismo
--      umbral, misma fuente), pero acá SÍ pueden ir junto a on_hand/
--      reserved/available reales porque esta vista ya está protegida por
--      security_invoker=true (RLS de tshirt_variant_stock) — a diferencia
--      de la función pública, que nunca expone on_hand/reserved.
--   2. admin_set_low_stock_threshold(p_threshold): única forma de cambiar
--      el umbral. Valida is_admin() adentro (no solo en la capa de
--      aplicación, mismo criterio que admin_set_tshirt_variant_stock),
--      valida p_threshold >= 0, hace UPDATE del singleton y devuelve el
--      valor guardado.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. admin_tshirt_variant_stock — agrega is_out_of_stock / is_low_stock
-- ============================================================
CREATE OR REPLACE VIEW public.admin_tshirt_variant_stock
WITH (security_invoker = true) AS
SELECT
  tv.id AS variant_id,
  tv.tshirt_id,
  t.name AS tshirt_name,
  t.reference AS tshirt_reference,
  tv.color,
  tv.size,
  img.url AS image_url,
  tvs.on_hand,
  tvs.reserved,
  (tvs.on_hand - tvs.reserved) AS available,
  (tvs.id IS NOT NULL) AS is_managed,
  tvs.updated_at AS stock_updated_at,
  (tvs.on_hand - tvs.reserved) <= 0 AS is_out_of_stock,
  (tvs.on_hand - tvs.reserved) > 0
    AND (tvs.on_hand - tvs.reserved) < (SELECT s.low_stock_threshold FROM public.stock_reservation_settings s WHERE s.id = 1)
    AS is_low_stock
FROM public.tshirt_variants tv
JOIN public.tshirt t ON t.id = tv.tshirt_id
LEFT JOIN public.tshirt_variant_stock tvs ON tvs.variant_id = tv.id
LEFT JOIN LATERAL (
  SELECT i.url
  FROM public.image i
  WHERE i.tshirt_id = t.id
  ORDER BY i.sequence ASC
  LIMIT 1
) img ON TRUE;

COMMENT ON VIEW public.admin_tshirt_variant_stock IS 'Proyección plana (una fila por variante de camiseta) de tshirt_variants + tshirt + tshirt_variant_stock, para que Admin -> Stock pueda buscar/filtrar/paginar con querys PostgREST normales. security_invoker=true: respeta la RLS real de tshirt_variant_stock (solo admin) para quien consulte la vista — on_hand/reserved/available/is_out_of_stock/is_low_stock llegan NULL para cualquiera que no sea admin. is_managed=false y las demás columnas de stock en NULL representan una variante sin fila en tshirt_variant_stock todavía ("no gestionada", disponibilidad ilimitada para el checkout — ver Fase 1). is_low_stock usa stock_reservation_settings.low_stock_threshold (Fase 3) — mismo umbral que get_tshirt_variant_availability, nunca un segundo valor hardcodeado.';

GRANT SELECT ON public.admin_tshirt_variant_stock TO authenticated;


-- ============================================================
-- 2. admin_set_low_stock_threshold
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_set_low_stock_threshold(p_threshold INT)
RETURNS INT
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede modificar esta configuración';
  END IF;

  IF p_threshold IS NULL OR p_threshold < 0 THEN
    RAISE EXCEPTION 'El umbral de últimas unidades no puede ser negativo';
  END IF;

  UPDATE public.stock_reservation_settings
  SET low_stock_threshold = p_threshold
  WHERE id = 1;

  RETURN p_threshold;
END;
$$;

COMMENT ON FUNCTION public.admin_set_low_stock_threshold IS 'Única forma de cambiar stock_reservation_settings.low_stock_threshold ("últimas unidades") desde Admin -> Stock. Requiere sesión de administrador (is_admin()) validado adentro de la función, mismo patrón que admin_set_tshirt_variant_stock.';

REVOKE ALL ON FUNCTION public.admin_set_low_stock_threshold FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_low_stock_threshold TO authenticated;

COMMIT;
