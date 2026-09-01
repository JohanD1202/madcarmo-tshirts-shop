-- ============================================================
-- Migration: PQRSF — formato de radicado PQRSF-MDC-, estados
-- forward-only y consulta pública de estado
-- ============================================================
-- Parte de 20261007000000_pqrsf_system.sql. NO rehace el sistema PQRSF:
-- solo modifica lo necesario. Aditiva y compatible con los datos existentes.
--
-- Escenario real al aplicar: la tabla public.pqrsf tiene 1 fila de prueba
-- (radicado 'PQRS-MDC-0001', status 'cerrada'). Esta migración NO la borra
-- ni reescribe su radicado (ver bloque opcional comentado al final). Efecto
-- sobre esa fila:
--   - radicado: intacto ('PQRS-MDC-0001'). El cambio de prefijo solo afecta
--     radicados NUEVOS. La app (lib/pqrsf/pqrsf_radicado.ts) valida ambos
--     prefijos en la consulta pública.
--   - status: sigue 'cerrada'. El UPDATE de remapeo de 'en_gestion' no la
--     toca (no matchea) y el pqrsf_status_check recreado admite 'cerrada'.
--   - trigger nuevo pqrsf_prevent_status_regression: 'cerrada' es terminal,
--     así que cualquier intento futuro de reabrirla se rechaza.
-- Secuencia public.pqrsf_radicado_seq: NO se reinicia ni se altera. Sigue en
-- last_value = 1 (consumido por la fila de prueba); el próximo nextval() es
-- 2, así que la primera PQRSF nueva será 'PQRSF-MDC-0002'.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. Radicado: prefijo PQRS-MDC- -> PQRSF-MDC-
-- ============================================================
-- Solo cambia el literal del prefijo. La SEQUENCE, el trigger BEFORE INSERT
-- y la garantía de atomicidad ante concurrencia son las mismas de
-- 20261007000000. Radicados ya emitidos quedan congelados por el trigger
-- pqrsf_prevent_non_status_change (inmutabilidad) — esta función solo aplica
-- a inserciones futuras.
CREATE OR REPLACE FUNCTION public.set_pqrsf_radicado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.radicado := 'PQRSF-MDC-' || lpad(nextval('public.pqrsf_radicado_seq')::text, 4, '0');
  RETURN NEW;
END;
$$;

COMMENT ON COLUMN public.pqrsf.radicado IS 'Formato PQRSF-MDC-0001, generado exclusivamente por el sistema (trigger pqrsf_set_radicado desde pqrsf_radicado_seq). Nunca editable ni reutilizable. Radicados históricos con el prefijo antiguo PQRS-MDC- se conservan tal cual. Espejo del formato en lib/pqrsf/pqrsf_radicado.ts.';


-- ============================================================
-- 2. Estados: se retira 'en_gestion' (FASE 2)
-- ============================================================
-- Remapeo de filas históricas ANTES de recrear el CHECK, en la misma
-- transacción. 'en_gestion' vivía entre 'en_revision' y 'respondida'; se
-- remapea a 'en_revision' (el estado válido inmediatamente anterior, nunca se
-- adelanta a 'respondida'). Guarda WHERE: no-op si no existe ninguna fila así
-- (es el caso hoy). El trigger pqrsf_prevent_status_regression aún no existe
-- en este punto de la transacción, así que este UPDATE no lo dispara.
UPDATE public.pqrsf SET status = 'en_revision' WHERE status = 'en_gestion';

ALTER TABLE public.pqrsf DROP CONSTRAINT IF EXISTS pqrsf_status_check;
ALTER TABLE public.pqrsf
  ADD CONSTRAINT pqrsf_status_check
  CHECK (status IN ('recibida', 'en_revision', 'respondida', 'cerrada'));

COMMENT ON COLUMN public.pqrsf.status IS 'recibida (inicial) | en_revision | respondida | cerrada. Solo lo cambia un admin (RLS), solo hacia adelante (trigger pqrsf_prevent_status_regression) y solo el campo status (trigger pqrsf_prevent_non_status_change).';


-- ============================================================
-- 3. Flujo de estados forward-only (FASE 3)
-- ============================================================
-- El CHECK garantiza que el valor sea uno de los 4 válidos; este trigger
-- garantiza además que la TRANSICIÓN sea hacia adelante:
--   recibida -> en_revision -> respondida -> cerrada
-- Cualquier retroceso, salto o cambio desde 'cerrada' se rechaza, sin
-- importar quién lo ejecute (admin vía RLS, service_role, REST). Espejo de
-- PQRSF_STATUS_TRANSITIONS en lib/pqrsf/pqrsf_constants.ts y del check de la
-- Server Action (lib/pqrsf/pqrsf_status_rules.ts) — defensa en profundidad,
-- mismo espíritu que "no confiar solo en el frontend".
-- Un UPDATE que no cambia el status (NEW.status = OLD.status) no se evalúa:
-- así no estorba a otras actualizaciones de fila.
CREATE OR REPLACE FUNCTION public.prevent_pqrsf_status_regression()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'recibida'    AND NEW.status = 'en_revision') OR
      (OLD.status = 'en_revision' AND NEW.status = 'respondida')  OR
      (OLD.status = 'respondida'  AND NEW.status = 'cerrada')
    ) THEN
      RAISE EXCEPTION 'Transición de estado de PQRSF no permitida: % -> %. El flujo solo avanza recibida -> en_revision -> respondida -> cerrada.', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pqrsf_prevent_status_regression ON public.pqrsf;
CREATE TRIGGER pqrsf_prevent_status_regression
BEFORE UPDATE ON public.pqrsf
FOR EACH ROW
EXECUTE FUNCTION public.prevent_pqrsf_status_regression();


-- ============================================================
-- 4. Consulta pública de estado por identificación + radicado (FASE 9)
-- ============================================================
-- Misma estrategia que get_order_tracking (20260805000000): NO relaja RLS,
-- expone un camino alterno SECURITY DEFINER que:
--   1. Exige AMBOS datos y hace match por igualdad EXACTA (sin ILIKE, sin
--      wildcards): no sirve para enumerar. Nunca devuelve nada solo con el
--      radicado.
--   2. Devuelve ÚNICAMENTE el whitelist de columnas necesarias para que el
--      cliente vea el estado de SU solicitud — nunca id, profile_id,
--      order_id, ni la identidad del solicitante (full_name, email, phone,
--      document_type, document_number). El whitelist vive en el SELECT de
--      abajo, no en el cliente.
--   3. Sin match -> NULL. La app muestra el mismo mensaje "no encontrada"
--      tanto si la pareja no existe como si el radicado pertenece a otra
--      identificación: nunca se revela la existencia de una PQRSF ajena.
CREATE OR REPLACE FUNCTION public.get_pqrsf_status(
  p_document_number TEXT,
  p_radicado        TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_document_number TEXT := TRIM(COALESCE(p_document_number, ''));
  v_radicado        TEXT := UPPER(TRIM(COALESCE(p_radicado, '')));
  v_result          JSONB;
BEGIN
  IF v_document_number = '' OR v_radicado = '' THEN
    RETURN NULL;
  END IF;

  SELECT to_jsonb(p) INTO v_result
  FROM (
    SELECT
      radicado,
      case_type,
      reason,
      subject,
      details,
      status,
      created_at,
      updated_at
    FROM public.pqrsf
    WHERE radicado = v_radicado
      AND TRIM(document_number) = v_document_number
  ) p;

  RETURN v_result; -- NULL si no hubo match
END;
$$;

COMMENT ON FUNCTION public.get_pqrsf_status IS 'Consulta pública del estado de una PQRSF (/contacto). Exige radicado + número de identificación exactos (nunca solo el radicado). SECURITY DEFINER: devuelve solo un whitelist de columnas seguras para el solicitante, nunca su identidad ni ids internos. Sin match -> NULL.';

REVOKE ALL ON FUNCTION public.get_pqrsf_status(TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_pqrsf_status(TEXT, TEXT) TO anon, authenticated;

COMMIT;


-- ============================================================
-- OPCIONAL — normalizar la fila de prueba histórica
-- ============================================================
-- Por defecto NO se ejecuta nada de esto: el radicado es inmutable por diseño
-- y la app ya soporta el prefijo antiguo. Descomenta UNO de los dos bloques
-- SOLO si quieres partir de cero con el registro de prueba 'PQRS-MDC-0001'.
--
-- (a) Borrarlo por completo:
--
-- BEGIN;
--   DELETE FROM public.pqrsf WHERE radicado = 'PQRS-MDC-0001';
-- COMMIT;
--
-- (b) Reescribir su radicado al prefijo nuevo (requiere desactivar
--     temporalmente el trigger de inmutabilidad):
--
-- BEGIN;
--   ALTER TABLE public.pqrsf DISABLE TRIGGER pqrsf_prevent_non_status_change;
--   UPDATE public.pqrsf SET radicado = 'PQRSF-MDC-0001' WHERE radicado = 'PQRS-MDC-0001';
--   ALTER TABLE public.pqrsf ENABLE TRIGGER pqrsf_prevent_non_status_change;
-- COMMIT;
