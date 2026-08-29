-- ============================================================
-- Migration: inventory_movements — snapshot inmutable de color/talla
-- ============================================================
-- Contexto:
--   `inventory_movements` (ver 20260906000000_stock_reservations_schema.sql)
--   solo guarda `variant_id` (referencia blanda, sin FK). El historial de
--   Admin -> Stock (MovementsHistory en ProductStockAdjustModal.tsx) resolvía
--   el color/talla de cada movimiento mirando el ESTADO ACTUAL de la
--   variante (tshirt_variants / cap_variants + cap.color). Eso hace que el
--   historial cambie retroactivamente cuando después se modifica, borra o
--   recolorea una variante — p. ej. "Cambiar Variante" de una gorra
--   (changeCapColorAction) reescribe cap.color con el mismo variant_id, y un
--   movimiento viejo pasaba a mostrar el color nuevo.
--
--   El negocio pidió que cada movimiento conserve la variante que tenía EN
--   EL MOMENTO en que ocurrió — un registro histórico inmutable.
--
-- Alcance:
--   1. `inventory_movements.variant_color` / `variant_size` (TEXT NULL):
--      instantánea de la identidad de la variante al momento del movimiento.
--   2. Trigger BEFORE INSERT `inventory_movements_capture_variant_snapshot`:
--      cuando la fila entra sin snapshot (todas las vías actuales —
--      transition_stock_reservation / admin_set_tshirt_variant_stock /
--      admin_set_cap_variant_stock — insertan sin estas columnas), lo
--      completa leyendo el color/talla vigente en ESE instante. A partir de
--      acá el valor queda congelado en la fila: editar/borrar la variante
--      después nunca lo toca. Se captura acá (y no modificando las 3
--      funciones que insertan movimientos, todas críticas de checkout) para
--      no reescribir su cuerpo — el trigger es un único punto, aditivo.
--   3. Backfill best-effort de las filas ya existentes desde el estado
--      actual de las variantes: es la única fuente posible para movimientos
--      previos a esta migración (nunca se guardó su valor histórico real).
--      Las filas cuya variante ya no existe quedan con NULL — MovementsHistory
--      cae de vuelta a la resolución en vivo solo para ese caso residual.
--
-- No incluido a propósito:
--   - No se tocan transition_stock_reservation / admin_set_*_variant_stock
--     ni ninguna función de checkout/pricing.
--   - No se guarda snapshot de nombre/referencia del producto: el historial
--     siempre se ve dentro del modal de UN producto concreto (su nombre y
--     referencia salen del encabezado), y renombrar el producto no cambia a
--     qué producto pertenece el movimiento.
-- ============================================================

BEGIN;

ALTER TABLE public.inventory_movements
  ADD COLUMN variant_color TEXT,
  ADD COLUMN variant_size  TEXT;

COMMENT ON COLUMN public.inventory_movements.variant_color IS 'Instantánea del color de la variante al momento del movimiento (camiseta: tshirt_variants.color; gorra: cap.color). Congelada por el trigger inventory_movements_capture_variant_snapshot — nunca se recalcula. NULL solo en filas históricas cuya variante ya no existía al hacer el backfill.';
COMMENT ON COLUMN public.inventory_movements.variant_size IS 'Instantánea de la talla de la variante al momento del movimiento (tshirt_variants.size / cap_variants.size). Misma semántica inmutable que variant_color.';

CREATE OR REPLACE FUNCTION public.inventory_movements_capture_variant_snapshot()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  -- Solo completa si la fila no trae ya un snapshot explícito (hoy ninguna
  -- vía lo hace, pero así un INSERT futuro puede pasar su propio valor).
  IF NEW.variant_color IS NOT NULL OR NEW.variant_size IS NOT NULL THEN
    RETURN NEW;
  END IF;

  IF NEW.product_type = 'tshirt' THEN
    SELECT color, size
      INTO NEW.variant_color, NEW.variant_size
    FROM public.tshirt_variants
    WHERE id = NEW.variant_id;
  ELSIF NEW.product_type = 'cap' THEN
    SELECT c.color, cv.size
      INTO NEW.variant_color, NEW.variant_size
    FROM public.cap_variants cv
    JOIN public.cap c ON c.id = cv.cap_id
    WHERE cv.id = NEW.variant_id;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS inventory_movements_capture_variant_snapshot ON public.inventory_movements;
CREATE TRIGGER inventory_movements_capture_variant_snapshot
  BEFORE INSERT ON public.inventory_movements
  FOR EACH ROW
  EXECUTE FUNCTION public.inventory_movements_capture_variant_snapshot();

-- Backfill best-effort desde el estado actual (única fuente para filas
-- previas a esta migración).
UPDATE public.inventory_movements m
SET variant_color = tv.color,
    variant_size  = tv.size
FROM public.tshirt_variants tv
WHERE m.product_type = 'tshirt'
  AND m.variant_id = tv.id
  AND m.variant_color IS NULL
  AND m.variant_size IS NULL;

UPDATE public.inventory_movements m
SET variant_color = c.color,
    variant_size  = cv.size
FROM public.cap_variants cv
JOIN public.cap c ON c.id = cv.cap_id
WHERE m.product_type = 'cap'
  AND m.variant_id = cv.id
  AND m.variant_color IS NULL
  AND m.variant_size IS NULL;

COMMIT;
