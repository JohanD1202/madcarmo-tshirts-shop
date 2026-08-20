-- ============================================================
-- Migration: Admin -> Stock unificado (camisetas + gorras) — Fase 4A
-- ============================================================
-- Contexto:
--   Especificación sección 8/9: la gorra debe aparecer como variante
--   gestionable en la MISMA página Admin -> Stock, no una página aparte.
--   admin_tshirt_variant_stock (Fase 2/3) solo consulta tshirt_variants —
--   se reemplaza por una vista nueva que UNE camisetas y gorras con una
--   columna product_type, y se agrega la RPC de escritura análoga para
--   gorras (mismo patrón exacto que admin_set_tshirt_variant_stock).
--
-- Alcance:
--   1. admin_set_cap_variant_stock(variant_id, new_on_hand, note): copia
--      exacta de admin_set_tshirt_variant_stock, operando sobre
--      cap_variants/cap_variant_stock. Mismas garantías: is_admin()
--      validado adentro, on_hand >= reserved, inicializar/editar es la
--      misma ruta (INSERT ... ON CONFLICT ON CONSTRAINT, mismo
--      mecanismo que la fase 2 usó para evitar la ambigüedad de nombre
--      con el OUT parameter de RETURNS TABLE — ver
--      20260907010000_fix_admin_set_tshirt_variant_stock_ambiguity.sql),
--      delta=0 sin movimiento, inventory_movements con
--      product_type='cap'.
--   2. admin_tshirt_variant_stock (DROP) -> admin_variant_stock (CREATE,
--      security_invoker=true): UNION ALL de camisetas y gorras, con
--      columnas genéricas (product_type, variant_id, product_id,
--      product_name, product_reference, color, size, image_url,
--      on_hand, reserved, available, is_managed, stock_updated_at,
--      is_out_of_stock, is_low_stock) — mismo criterio de cálculo que ya
--      usaba la vista de camisetas, ahora también para gorras (color
--      sale de cap.color, no de cap_variants, que no tiene esa columna —
--      ver auditoría de esta fase). No se verificó ninguna otra vista ni
--      función que dependa de admin_tshirt_variant_stock antes del DROP
--      (solo se consulta desde lib/services/stock_service.ts, capa de
--      aplicación, que se actualiza junto con esta migración).
-- ============================================================

BEGIN;

-- ============================================================
-- 1. admin_set_cap_variant_stock
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_set_cap_variant_stock(
  p_variant_id  UUID,
  p_new_on_hand INT,
  p_note        TEXT DEFAULT NULL
)
RETURNS TABLE (variant_id UUID, on_hand INT, reserved INT, available INT, movement_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id      UUID := auth.uid();
  v_old_on_hand   INT;
  v_reserved      INT;
  v_delta         INT;
  v_movement_type TEXT;
  v_movement_id   UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede modificar el inventario';
  END IF;

  IF p_variant_id IS NULL THEN
    RAISE EXCEPTION 'Variante inválida';
  END IF;

  IF p_new_on_hand IS NULL OR p_new_on_hand < 0 THEN
    RAISE EXCEPTION 'El stock físico no puede ser negativo';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.cap_variants cv WHERE cv.id = p_variant_id) THEN
    RAISE EXCEPTION 'La variante no existe';
  END IF;

  -- Crea la fila (on_hand=0, reserved=0) SOLO si la variante todavía no
  -- estaba gestionada — mismo mecanismo unificado que
  -- admin_set_tshirt_variant_stock.
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved)
  VALUES (p_variant_id, 0, 0)
  ON CONFLICT ON CONSTRAINT cap_variant_stock_variant_id_key DO NOTHING;

  SELECT cvs.on_hand, cvs.reserved INTO v_old_on_hand, v_reserved
  FROM public.cap_variant_stock cvs
  WHERE cvs.variant_id = p_variant_id
  FOR UPDATE;

  IF p_new_on_hand < v_reserved THEN
    RAISE EXCEPTION 'El stock físico no puede ser menor que las unidades actualmente reservadas (reservadas: %)', v_reserved;
  END IF;

  v_delta := p_new_on_hand - v_old_on_hand;

  UPDATE public.cap_variant_stock cvs
  SET on_hand = p_new_on_hand
  WHERE cvs.variant_id = p_variant_id;

  IF v_delta <> 0 THEN
    v_movement_type := CASE WHEN v_delta > 0 THEN 'restock' ELSE 'adjustment' END;

    INSERT INTO public.inventory_movements (
      variant_id, product_type, movement_type, quantity_delta, order_id, reservation_id, created_by, note
    ) VALUES (
      p_variant_id, 'cap', v_movement_type, v_delta, NULL, NULL, v_admin_id, NULLIF(TRIM(p_note), '')
    )
    RETURNING id INTO v_movement_id;
  END IF;

  RETURN QUERY SELECT p_variant_id, p_new_on_hand, v_reserved, p_new_on_hand - v_reserved, v_movement_id;
END;
$$;

COMMENT ON FUNCTION public.admin_set_cap_variant_stock IS 'Única forma de modificar cap_variant_stock.on_hand desde Admin -> Stock. Copia exacta de admin_set_tshirt_variant_stock (mismas garantías: is_admin() adentro, on_hand >= reserved, inicializar/editar unificado, inventory_movements con product_type=cap, delta=0 sin movimiento).';

REVOKE ALL ON FUNCTION public.admin_set_cap_variant_stock FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_cap_variant_stock TO authenticated;


-- ============================================================
-- 2. admin_tshirt_variant_stock -> admin_variant_stock (unificada)
-- ============================================================
DROP VIEW IF EXISTS public.admin_tshirt_variant_stock;

CREATE VIEW public.admin_variant_stock
WITH (security_invoker = true) AS
SELECT
  'tshirt'::text AS product_type,
  tv.id AS variant_id,
  tv.tshirt_id AS product_id,
  t.name AS product_name,
  t.reference AS product_reference,
  tv.color,
  tv.size,
  timg.url AS image_url,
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
  SELECT i.url FROM public.image i WHERE i.tshirt_id = t.id ORDER BY i.sequence ASC LIMIT 1
) timg ON TRUE

UNION ALL

SELECT
  'cap'::text AS product_type,
  cv.id AS variant_id,
  cv.cap_id AS product_id,
  c.name AS product_name,
  c.reference AS product_reference,
  -- El color de una gorra vive en cap.color (cap_variants no tiene esa
  -- columna, ver auditoría de esta fase) — a diferencia de camisetas,
  -- donde el color sí es propio de cada variante.
  c.color,
  cv.size,
  cimg.url AS image_url,
  cvs.on_hand,
  cvs.reserved,
  (cvs.on_hand - cvs.reserved) AS available,
  (cvs.id IS NOT NULL) AS is_managed,
  cvs.updated_at AS stock_updated_at,
  (cvs.on_hand - cvs.reserved) <= 0 AS is_out_of_stock,
  (cvs.on_hand - cvs.reserved) > 0
    AND (cvs.on_hand - cvs.reserved) < (SELECT s.low_stock_threshold FROM public.stock_reservation_settings s WHERE s.id = 1)
    AS is_low_stock
FROM public.cap_variants cv
JOIN public.cap c ON c.id = cv.cap_id
LEFT JOIN public.cap_variant_stock cvs ON cvs.variant_id = cv.id
LEFT JOIN LATERAL (
  SELECT i.url FROM public.cap_images i WHERE i.cap_id = c.id ORDER BY i.sequence ASC LIMIT 1
) cimg ON TRUE;

COMMENT ON VIEW public.admin_variant_stock IS 'Proyección plana unificada (una fila por variante de camiseta O gorra, columna product_type distingue cuál) de tshirt_variants+tshirt+tshirt_variant_stock UNION cap_variants+cap+cap_variant_stock, para que Admin -> Stock busque/filtre/pagine con querys PostgREST normales sobre una sola tabla lógica. Reemplaza a admin_tshirt_variant_stock (Fase 2/3, eliminada en esta migración). security_invoker=true: respeta la RLS real de tshirt_variant_stock/cap_variant_stock (solo admin) — on_hand/reserved/available/is_out_of_stock/is_low_stock llegan NULL para cualquiera que no sea admin. is_managed=false representa una variante sin fila de stock todavía ("no gestionada", disponibilidad ilimitada para el checkout).';

GRANT SELECT ON public.admin_variant_stock TO authenticated;

COMMIT;
