-- ============================================================
-- Migration: inventario de gorras — cap_variant_stock (Fase 4A)
-- ============================================================
-- Contexto (auditoría previa a este archivo):
--   cap_variants (creada en 20260827000000_caps_product_type.sql) es
--   (id, cap_id, size, available) — a propósito SIN columna color: el
--   color de una gorra vive en `cap.color`, no por variante (una gorra
--   tiene un único color y hoy una única talla 'U'). Por eso la unidad de
--   inventario acá es cap_variants.id, NO una combinación color+talla
--   como en camisetas — mismo concepto ("una fila de stock por variante
--   vendible"), aplicado sobre la variante real de gorra tal como existe,
--   sin inventarle una columna color que no tiene.
--
--   Ninguna tabla de Fase 1/2/3 se toca acá. cap_variant_stock es
--   exactamente el mismo patrón que tshirt_variant_stock
--   (20260906000000_stock_reservations_schema.sql): mismas columnas,
--   mismos CHECK, mismo criterio "sin fila = no gestionada = disponibilidad
--   ilimitada", misma RLS (admin-only SELECT, cero policies de escritura).
--   Se verificó antes de escribir esto que no existe ya ninguna tabla ni
--   función relacionada con stock de gorras.
--
-- Alcance:
--   1. cap_variant_stock: mismas columnas/constraints que
--      tshirt_variant_stock (on_hand/reserved, reserved <= on_hand,
--      on_hand >= 0, reserved >= 0, UNIQUE variant_id, FK real a
--      cap_variants(id) ON DELETE CASCADE — igual razonamiento que
--      tshirt_variant_stock: no hay polimorfismo que resolver en ESTA
--      tabla, solo en stock_reservation_items/inventory_movements, que
--      Fase 1 ya dejó preparadas o se ajustan en la migración siguiente).
--   2. reserve_cap_variant_stock(variant_id, quantity): copia exacta del
--      patrón de reserve_tshirt_variant_stock — un único UPDATE ... WHERE
--      atómico (sin SELECT+UPDATE separados), variante sin fila = no
--      gestionada = TRUE (ilimitado), variante con fila pero sin
--      suficiente disponible = FALSE. Sin GRANT a ningún rol de
--      PostgREST: solo invocable desde dentro de prepare_wompi_payment
--      (mismo patrón exacto que reserve_tshirt_variant_stock).
-- ============================================================

BEGIN;

-- ============================================================
-- 1. CAP_VARIANT_STOCK
-- ============================================================
CREATE TABLE public.cap_variant_stock (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id  UUID NOT NULL UNIQUE REFERENCES public.cap_variants(id) ON DELETE CASCADE,
  on_hand     INT NOT NULL CHECK (on_hand >= 0),
  reserved    INT NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT cap_variant_stock_reserved_le_on_hand CHECK (reserved <= on_hand)
);

COMMENT ON TABLE public.cap_variant_stock IS 'Inventario físico real por variante de gorra (cap_variants — talla única, el color vive en cap.color). Mismo contrato que tshirt_variant_stock: autoridad final on_hand/reserved, disponible = on_hand - reserved siempre calculado. Sin fila = no gestionada = disponibilidad ilimitada (ver reserve_cap_variant_stock).';
COMMENT ON COLUMN public.cap_variant_stock.on_hand IS 'Unidades físicas totales. Solo cambia al consumirse una reserva (venta) o, en fases futuras, por restock/devolución/ajuste manual desde Admin.';
COMMENT ON COLUMN public.cap_variant_stock.reserved IS 'Unidades actualmente bloqueadas por reservas activas (stock_reservations vía stock_reservation_items). Nunca se modifica directamente: solo vía reserve_cap_variant_stock / transition_stock_reservation.';

CREATE TRIGGER set_cap_variant_stock_updated_at
BEFORE UPDATE ON public.cap_variant_stock
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.cap_variant_stock ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin can view cap_variant_stock"
  ON public.cap_variant_stock FOR SELECT
  USING (public.is_admin());

-- Sin policies de INSERT/UPDATE/DELETE para nadie (ni admin): toda
-- escritura pasa por funciones SECURITY DEFINER, igual patrón que
-- tshirt_variant_stock/payment_attempts.


-- ============================================================
-- 2. reserve_cap_variant_stock
-- ============================================================
CREATE OR REPLACE FUNCTION public.reserve_cap_variant_stock(
  p_variant_id UUID,
  p_quantity   INT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rows INT;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'reserve_cap_variant_stock: la cantidad debe ser mayor a cero';
  END IF;

  -- Única sentencia atómica — mismo razonamiento exacto que
  -- reserve_tshirt_variant_stock (ver 20260906010000_stock_reservations_functions.sql):
  -- el UPDATE bloquea la fila y re-evalúa la condición de disponibilidad
  -- en el mismo paso, sin ventana de carrera entre leer y escribir.
  UPDATE public.cap_variant_stock
  SET reserved = reserved + p_quantity
  WHERE variant_id = p_variant_id
    AND on_hand - reserved >= p_quantity;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 1 THEN
    RETURN TRUE;
  END IF;

  -- Sin fila = no gestionada todavía = disponibilidad ilimitada (mismo
  -- contrato que reserve_tshirt_variant_stock). Con fila pero sin alcanzar
  -- la cantidad pedida = FALSE.
  IF EXISTS (SELECT 1 FROM public.cap_variant_stock WHERE variant_id = p_variant_id) THEN
    RETURN FALSE;
  END IF;

  RETURN TRUE;
END;
$$;

COMMENT ON FUNCTION public.reserve_cap_variant_stock IS 'Reserva atómica de stock para una variante de gorra — copia exacta del patrón de reserve_tshirt_variant_stock, adaptada a cap_variant_stock. TRUE si se reservó (o si la variante no está rastreada = ilimitada); FALSE si está rastreada y no alcanza. Llamada exclusivamente desde prepare_wompi_payment.';

REVOKE ALL ON FUNCTION public.reserve_cap_variant_stock FROM PUBLIC;
-- Sin GRANT a anon/authenticated/service_role: mismo criterio que
-- reserve_tshirt_variant_stock — solo se invoca desde dentro de otra
-- función SECURITY DEFINER (prepare_wompi_payment).

COMMIT;
