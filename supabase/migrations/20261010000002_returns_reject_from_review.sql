-- ============================================================
-- Migration: rechazo de una devolución desde "En revisión"
-- ============================================================
-- Aditiva sobre 20261009000000..0003 + 20261010000000 (que aún NO se han
-- aplicado — se aplican TODAS juntas, en orden). No recrea tablas ni cambia
-- el CHECK de estado (ya admite 'rechazada' y 'no_aceptada'): solo ajusta la
-- máquina de transiciones (trigger prevent_returns_status_regression).
--
-- Cambios respecto a 20261010000000:
--   1. 'rechazada' pasa a ser un estado del FLUJO ACTIVO, alcanzable desde:
--        - 'en_revision'  -> la solicitud no cumple las condiciones y se
--          rechaza SIN pedirle al cliente que envíe el paquete.
--        - 'recibida'     -> la inspección física determina que la
--          devolución no procede.
--      En AMBOS casos es el mismo estado 'rechazada' (no se crea otro).
--      El motivo del rechazo es obligatorio (lo valida la capa de
--      aplicación: return_status_rules.ts + updateReturnStatus) y se envía
--      al cliente en el correo de rechazo.
--   2. 'no_aceptada' SALE del flujo activo (se unifica en 'rechazada'). Se
--      conserva como valor válido con "salida" -> 'cerrada' para
--      devoluciones históricas que ya lo tengan.
--   3. No se toca ninguna regla de plazo (retracto 5 días hábiles / garantía
--      90 días calendario), ni create_return, ni within_*_days.
--
-- Espejo EXACTO de RETURN_STATUS_TRANSITIONS (lib/returns/return_constants.ts)
-- y del check de la Server Action (lib/returns/return_status_rules.ts).
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.prevent_returns_status_regression()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      -- ---- Flujo activo ----
      (OLD.status = 'solicitud_recibida' AND NEW.status = 'en_revision') OR
      (OLD.status = 'en_revision' AND NEW.status IN ('en_transito', 'rechazada')) OR
      (OLD.status = 'en_transito' AND NEW.status = 'recibida') OR
      (OLD.status = 'recibida' AND NEW.status IN ('aceptada_y_reembolsada', 'rechazada')) OR
      (OLD.status = 'aceptada_y_reembolsada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'rechazada' AND NEW.status = 'cerrada') OR
      -- ---- Salidas de estados retirados del flujo activo (solo históricos) ----
      (OLD.status = 'no_aceptada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'aprobada' AND NEW.status IN ('en_transito', 'cerrada')) OR
      (OLD.status = 'aceptada' AND NEW.status IN ('aceptada_y_reembolsada', 'reembolsada', 'cerrada')) OR
      (OLD.status = 'reembolsada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'informacion_adicional_requerida' AND NEW.status IN ('en_transito', 'cerrada')) OR
      (OLD.status = 'recogida_pendiente' AND NEW.status IN ('en_transito', 'cerrada')) OR
      (OLD.status = 'en_inspeccion' AND NEW.status IN ('aceptada_y_reembolsada', 'no_aceptada', 'rechazada', 'cerrada')) OR
      (OLD.status = 'reembolso_pendiente' AND NEW.status = 'cerrada')
    ) THEN
      RAISE EXCEPTION 'Transición de estado de devolución no permitida: % -> %. El flujo solo avanza.', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON COLUMN public.returns.status IS 'Flujo forward-only definitivo: solicitud_recibida -> en_revision -> (rechazada | en_transito). en_transito -> recibida -> (aceptada_y_reembolsada | rechazada). rechazada -> cerrada; aceptada_y_reembolsada -> cerrada. no_aceptada/aprobada/aceptada/reembolsada quedan solo como valores históricos. Ver RETURN_STATUS_TRANSITIONS en lib/returns/return_constants.ts y prevent_returns_status_regression.';

COMMIT;
