-- ============================================================
-- Migration: PQRSF — respuesta real al cliente + eliminar "Pedido Relacionado"
-- ============================================================
-- Contexto:
--   1. RESPUESTA. Hasta ahora "Responder solicitud" era solo un mailto: y el
--      estado 'respondida' se alcanzaba moviendo el <select> a mano. Ahora:
--        - Se guarda la respuesta (response_message) con quién la envió
--          (responded_by) y cuándo (responded_at).
--        - El paso En revisión -> Respondida SOLO ocurre vía respond_pqrsf
--          (RPC SECURITY DEFINER): exige respuesta no vacía.
--        - La base RECHAZA marcar 'respondida' sin response_message, venga
--          por donde venga (defensa en profundidad).
--        - Bitácora de estados: nueva tabla pqrsf_status_history (espejo de
--          return_status_history), la escribe sola un trigger.
--   2. "Pedido Relacionado" (pqrsf.order_id) no lo usa ningún flujo activo
--      (el formulario /contacto nunca lo envía; solo se pintaba en el
--      detalle admin). Se elimina la columna, su índice y el parámetro
--      p_order_id de create_pqrsf. NO se tocan datos de PQRSF existentes.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. Columnas de respuesta
-- ============================================================
ALTER TABLE public.pqrsf
  ADD COLUMN IF NOT EXISTS response_message TEXT,
  ADD COLUMN IF NOT EXISTS responded_at     TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS responded_by     UUID REFERENCES auth.users(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.pqrsf.response_message IS 'Respuesta redactada por el administrador y enviada al cliente por correo. Obligatoria para llegar a status = respondida. La setea SOLO respond_pqrsf.';
COMMENT ON COLUMN public.pqrsf.responded_at IS 'Instante en que se registró/envió la respuesta (lo pone respond_pqrsf).';
COMMENT ON COLUMN public.pqrsf.responded_by IS 'auth.users.id del administrador que respondió (lo pone respond_pqrsf desde auth.uid()).';

-- ============================================================
-- 2. Eliminar order_id ("Pedido Relacionado")
-- ============================================================
DROP INDEX IF EXISTS public.idx_pqrsf_order_id;
ALTER TABLE public.pqrsf DROP COLUMN IF EXISTS order_id;

-- ============================================================
-- 3. Inmutabilidad: sin order_id, con columnas de respuesta, guarda de 'respondida'
-- ============================================================
-- Reemplaza prevent_pqrsf_non_status_change de 20261007000000:
--   * Quita la comparación de order_id (columna ya no existe).
--   * Permite que cambien response_message / responded_at / responded_by.
--   * Bloquea marcar 'respondida' sin una respuesta registrada.
CREATE OR REPLACE FUNCTION public.prevent_pqrsf_non_status_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.radicado        IS DISTINCT FROM OLD.radicado
     OR NEW.id           IS DISTINCT FROM OLD.id
     OR NEW.profile_id   IS DISTINCT FROM OLD.profile_id
     OR NEW.full_name    IS DISTINCT FROM OLD.full_name
     OR NEW.document_type   IS DISTINCT FROM OLD.document_type
     OR NEW.document_number IS DISTINCT FROM OLD.document_number
     OR NEW.email        IS DISTINCT FROM OLD.email
     OR NEW.phone        IS DISTINCT FROM OLD.phone
     OR NEW.case_type    IS DISTINCT FROM OLD.case_type
     OR NEW.reason       IS DISTINCT FROM OLD.reason
     OR NEW.subject      IS DISTINCT FROM OLD.subject
     OR NEW.details      IS DISTINCT FROM OLD.details
     OR NEW.created_at   IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Una PQRSF solo admite cambios de estado y de respuesta: el radicado, los datos del solicitante y el contenido del caso son inmutables';
  END IF;

  -- Una respuesta, una vez registrada, no se borra ni se reescribe.
  IF OLD.response_message IS NOT NULL
     AND NEW.response_message IS DISTINCT FROM OLD.response_message
  THEN
    RAISE EXCEPTION 'La respuesta enviada al cliente no puede modificarse';
  END IF;

  -- No se puede llegar a 'respondida' sin una respuesta real.
  IF NEW.status = 'respondida'
     AND COALESCE(TRIM(NEW.response_message), '') = ''
  THEN
    RAISE EXCEPTION 'No se puede marcar una PQRSF como Respondida sin una respuesta registrada. Usa "Responder solicitud".';
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================
-- 4. create_pqrsf sin p_order_id
-- ============================================================
DROP FUNCTION IF EXISTS public.create_pqrsf(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID);

CREATE FUNCTION public.create_pqrsf(
  p_full_name        TEXT,
  p_document_type    TEXT,
  p_document_number  TEXT,
  p_email            TEXT,
  p_phone            TEXT,
  p_case_type        TEXT,
  p_reason           TEXT,
  p_subject          TEXT,
  p_details          TEXT
)
RETURNS TABLE (id UUID, radicado TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id  UUID := auth.uid();
  v_full_name   TEXT := TRIM(COALESCE(p_full_name, ''));
  v_doc_number  TEXT := TRIM(COALESCE(p_document_number, ''));
  v_email       TEXT := lower(TRIM(COALESCE(p_email, '')));
  v_phone       TEXT := TRIM(COALESCE(p_phone, ''));
  v_reason      TEXT := TRIM(COALESCE(p_reason, ''));
  v_subject     TEXT := TRIM(COALESCE(p_subject, ''));
  v_details     TEXT := TRIM(COALESCE(p_details, ''));
  v_id          UUID;
  v_radicado    TEXT;
BEGIN
  IF v_full_name = ''  THEN RAISE EXCEPTION 'El nombre completo es requerido'; END IF;
  IF v_doc_number = ''  THEN RAISE EXCEPTION 'El número de documento es requerido'; END IF;
  IF v_email = ''       THEN RAISE EXCEPTION 'El correo electrónico es requerido'; END IF;
  IF v_email NOT LIKE '%_@_%._%' THEN RAISE EXCEPTION 'El correo electrónico no es válido'; END IF;
  IF v_phone = ''       THEN RAISE EXCEPTION 'El teléfono es requerido'; END IF;
  IF v_reason = ''      THEN RAISE EXCEPTION 'El motivo es requerido'; END IF;
  IF v_subject = ''     THEN RAISE EXCEPTION 'El asunto es requerido'; END IF;
  IF v_details = ''     THEN RAISE EXCEPTION 'Los detalles son requeridos'; END IF;

  IF p_case_type NOT IN ('peticion', 'queja', 'reclamo', 'sugerencia', 'felicitacion') THEN
    RAISE EXCEPTION 'Tipo de caso inválido: %', p_case_type;
  END IF;
  IF p_document_type NOT IN ('CC', 'TI', 'CE', 'NIT', 'PPT', 'PA') THEN
    RAISE EXCEPTION 'Tipo de documento inválido: %', p_document_type;
  END IF;

  INSERT INTO public.pqrsf (
    profile_id, full_name, document_type, document_number,
    email, phone, case_type, reason, subject, details
  ) VALUES (
    v_profile_id, v_full_name, p_document_type, v_doc_number,
    v_email, v_phone, p_case_type, v_reason, v_subject, v_details
  )
  RETURNING pqrsf.id, pqrsf.radicado INTO v_id, v_radicado;

  RETURN QUERY SELECT v_id, v_radicado;
END;
$$;

COMMENT ON FUNCTION public.create_pqrsf IS 'Única vía de creación de una PQRSF. SECURITY DEFINER: profile_id = auth.uid() (NULL para invitados). Devuelve id + radicado (lo pone el trigger pqrsf_set_radicado). Sin relación con pedidos.';

REVOKE ALL ON FUNCTION public.create_pqrsf(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_pqrsf(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT) TO anon, authenticated;

-- ============================================================
-- 5. Bitácora de estados — public.pqrsf_status_history
-- ============================================================
-- Espejo EXACTO de return_status_history (20261009000000): append-only, la
-- escribe sola log_pqrsf_status_history en INSERT y en cada UPDATE OF status.
CREATE TABLE IF NOT EXISTS public.pqrsf_status_history (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  pqrsf_id         UUID NOT NULL REFERENCES public.pqrsf(id) ON DELETE CASCADE,
  status           TEXT NOT NULL,
  previous_status  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pqrsf_status_history_pqrsf_id
  ON public.pqrsf_status_history (pqrsf_id, created_at);

COMMENT ON TABLE public.pqrsf_status_history IS 'Bitácora de cambios de estado de una PQRSF (la escribe sola el trigger log_pqrsf_status_history). Append-only. Espejo de return_status_history.';

CREATE OR REPLACE FUNCTION public.log_pqrsf_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.pqrsf_status_history (pqrsf_id, status, previous_status)
    VALUES (NEW.id, NEW.status, NULL);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.pqrsf_status_history (pqrsf_id, status, previous_status)
    VALUES (NEW.id, NEW.status, OLD.status);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS pqrsf_log_status_history_ins ON public.pqrsf;
CREATE TRIGGER pqrsf_log_status_history_ins
AFTER INSERT ON public.pqrsf
FOR EACH ROW
EXECUTE FUNCTION public.log_pqrsf_status_history();

DROP TRIGGER IF EXISTS pqrsf_log_status_history_upd ON public.pqrsf;
CREATE TRIGGER pqrsf_log_status_history_upd
AFTER UPDATE OF status ON public.pqrsf
FOR EACH ROW
EXECUTE FUNCTION public.log_pqrsf_status_history();

-- Backfill: una fila por cada PQRSF existente con su estado actual (para que
-- el detalle admin no muestre un historial vacío en las PQRSF previas).
INSERT INTO public.pqrsf_status_history (pqrsf_id, status, previous_status, created_at)
SELECT p.id, p.status, NULL, p.created_at
FROM public.pqrsf p
WHERE NOT EXISTS (
  SELECT 1 FROM public.pqrsf_status_history h WHERE h.pqrsf_id = p.id
);

ALTER TABLE public.pqrsf_status_history ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "admin reads all pqrsf_history" ON public.pqrsf_status_history;
CREATE POLICY "admin reads all pqrsf_history" ON public.pqrsf_status_history FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "customer sees own pqrsf_history" ON public.pqrsf_status_history;
CREATE POLICY "customer sees own pqrsf_history" ON public.pqrsf_status_history FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.pqrsf p
    WHERE p.id = pqrsf_id AND p.profile_id IS NOT NULL AND p.profile_id = auth.uid()
  ));

-- ============================================================
-- 6. respond_pqrsf — única vía En revisión -> Respondida
-- ============================================================
CREATE OR REPLACE FUNCTION public.respond_pqrsf(p_id UUID, p_message TEXT)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_msg    TEXT := TRIM(COALESCE(p_message, ''));
  v_status TEXT;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'No autorizado';
  END IF;
  IF v_msg = '' THEN
    RAISE EXCEPTION 'La respuesta es obligatoria';
  END IF;

  SELECT status INTO v_status FROM public.pqrsf WHERE id = p_id;
  IF v_status IS NULL THEN
    RAISE EXCEPTION 'PQRSF no encontrada';
  END IF;
  IF v_status <> 'en_revision' THEN
    RAISE EXCEPTION 'Solo puedes responder una PQRSF que esté En revisión (estado actual: %)', v_status;
  END IF;

  UPDATE public.pqrsf
  SET response_message = v_msg,
      responded_at     = NOW(),
      responded_by     = auth.uid(),
      status           = 'respondida'
  WHERE id = p_id;
END;
$$;

COMMENT ON FUNCTION public.respond_pqrsf IS 'Única vía para pasar una PQRSF de En revisión a Respondida: registra la respuesta (response_message/responded_at/responded_by) y mueve el estado en un solo UPDATE. SECURITY DEFINER + is_admin().';

REVOKE ALL ON FUNCTION public.respond_pqrsf(UUID, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.respond_pqrsf(UUID, TEXT) TO authenticated;

COMMIT;
