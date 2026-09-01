-- ============================================================
-- Migration: sistema de PQRSF (Peticiones, Quejas, Reclamos,
-- Sugerencias y Felicitaciones)
-- ============================================================
-- Contexto:
--   El formulario público /contacto pasa de ser solo UI a persistir cada
--   solicitud como una fila de public.pqrsf, con un número de radicado
--   autogenerado y un ciclo de estados que el Panel Admin gestiona.
--   Puede enviarlo tanto un visitante SIN cuenta como un usuario
--   autenticado (y, si aplica, relacionado con uno de sus pedidos).
--
--   Diseño alineado con lo que ya hace Madcarmo, sin inventar mecanismos
--   nuevos:
--     - radicado: SEQUENCE + trigger BEFORE INSERT + trigger que bloquea
--       cualquier cambio posterior + UNIQUE — mismo patrón EXACTO que
--       tshirt.reference (20260730000000) y orders.reference
--       (20260802000000). El formato "PQRS-MDC-0001" se genera SOLO en
--       Postgres: el frontend nunca decide el siguiente número. Una
--       SEQUENCE es atómica ante inserciones concurrentes (nextval() nunca
--       entrega el mismo valor a dos transacciones), así que "Cliente A" y
--       "Cliente B" enviando a la vez obtienen radicados distintos sin
--       ninguna lógica de bloqueo adicional. El mismo formato vive
--       espejado en lib/pqrsf/pqrsf_radicado.ts (solo para tests/ю display),
--       nunca como fuente de verdad.
--     - case_type / status: CHECK constraints con nombre explícito — un
--       valor fuera del dominio es rechazado por la base, no solo por la
--       app (mismo criterio que orders_status_check en 20260823000000).
--     - RLS: la tabla NO tiene policy de INSERT/UPDATE/DELETE para
--       anon/authenticated. La ÚNICA puerta para crear una PQRSF es la
--       función SECURITY DEFINER create_pqrsf (misma estrategia que
--       create_checkout_order para orders / guest checkout). El admin
--       gestiona vía la policy "admin manages all pqrsf" (public.is_admin(),
--       la misma función unificada de 20260706000001). Un cliente
--       autenticado puede LEER sus propias PQRSF (preparado para una
--       futura consulta por radicado desde Mi Cuenta), nunca modificarlas.
--     - Inmutabilidad: un trigger BEFORE UPDATE deja cambiar ÚNICAMENTE
--       `status` (y `updated_at`). Radicado, identidad del solicitante,
--       contenido del caso y relaciones quedan congelados tras la
--       creación — ni el admin ni el service_role los editan por esta vía
--       (la gestión del caso solo mueve el estado). Esto hace innecesario
--       auditar columna por columna en la capa de aplicación.
--
--   Escalabilidad (FASE 15 del requisito — NO implementado aquí, pero el
--   esquema no lo estorba): respuestas del admin, historial de cambios de
--   estado, mensajes internos, adjuntos, email al cambiar de estado,
--   consulta pública por radicado, SLA... todo eso son tablas/columnas
--   nuevas que se agregan después sin tocar esta. No se crean todavía.
--
-- No incluido a propósito:
--   - Máquina de transiciones de estado a nivel de base de datos: igual
--     criterio que orders (ver 20260823000000) — el CHECK garantiza que el
--     valor sea uno de los 5 válidos; qué transición es "razonable" se
--     decide en la app, y RLS ya restringe QUIÉN puede cambiarlo (solo
--     admin).
-- ============================================================

BEGIN;

-- pg_trgm: ya lo usa la búsqueda de orders (20260916010000). IF NOT EXISTS
-- lo hace inofensivo si ya está instalado.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============================================================
-- 1. SEQUENCE del radicado — fuente de verdad del contador
-- ============================================================
-- Nunca retrocede ni reutiliza un valor, ni siquiera si la fila que lo
-- consumió se borra o si la transacción hace rollback — exactamente el
-- contrato "radicado único, nunca duplicado, nunca reasignado".
CREATE SEQUENCE IF NOT EXISTS public.pqrsf_radicado_seq;

-- ============================================================
-- 2. TABLA public.pqrsf
-- ============================================================
CREATE TABLE public.pqrsf (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  -- Lo asigna SIEMPRE el trigger pqrsf_set_radicado (BEFORE INSERT, corre
  -- antes de que se evalúe el NOT NULL) desde la secuencia — cualquier
  -- valor que venga en el INSERT se ignora. UNIQUE se agrega justo debajo.
  radicado         TEXT NOT NULL,
  -- Ambas relaciones OPCIONALES: el formulario puede enviarlo un visitante
  -- sin cuenta (profile_id NULL) y no siempre hay un pedido de por medio
  -- (una felicitación general no tiene order_id). ON DELETE SET NULL: si el
  -- pedido o el perfil se eliminan, la PQRSF sobrevive como registro
  -- histórico sin romper el borrado (nunca CASCADE — una PQRSF no
  -- desaparece porque se depure un pedido).
  profile_id       UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  order_id         UUID REFERENCES public.orders(id) ON DELETE SET NULL,

  full_name        TEXT NOT NULL,
  document_type    TEXT NOT NULL,
  document_number  TEXT NOT NULL,
  email            TEXT NOT NULL,
  phone            TEXT NOT NULL,

  -- Tipo de caso: los 5 valores del formulario /contacto (FASE 2). Se
  -- guardan como slug estable ('reclamo'), la etiqueta con tilde
  -- ('Reclamo') vive en lib/pqrsf/pqrsf_constants.ts.
  case_type        TEXT NOT NULL,
  -- Motivo: texto libre controlado por el <select> del formulario (lista
  -- en lib/pqrsf/pqrsf_constants.ts). No se hace CHECK contra esa lista a
  -- propósito — la lista de motivos evoluciona con el negocio más rápido
  -- que una migración, y un motivo retirado no debe invalidar PQRSF
  -- históricas. La app sí valida contra la lista vigente al crear.
  reason           TEXT NOT NULL,
  subject          TEXT NOT NULL,
  details          TEXT NOT NULL,

  -- Ciclo de vida gestionado desde el Panel Admin (FASE 4). Nace en
  -- 'recibida'.
  status           TEXT NOT NULL DEFAULT 'recibida',

  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT pqrsf_case_type_check
    CHECK (case_type IN ('peticion', 'queja', 'reclamo', 'sugerencia', 'felicitacion')),
  CONSTRAINT pqrsf_status_check
    CHECK (status IN ('recibida', 'en_revision', 'en_gestion', 'respondida', 'cerrada')),
  CONSTRAINT pqrsf_document_type_check
    CHECK (document_type IN ('CC', 'TI', 'CE', 'NIT', 'PPT', 'PA')),
  -- Longitudes defensivas: no reglas de negocio finas (esas viven en
  -- lib/pqrsf/pqrsf_validation.ts), solo cotas que impiden basura obvia.
  CONSTRAINT pqrsf_full_name_len_check       CHECK (char_length(full_name) BETWEEN 2 AND 150),
  CONSTRAINT pqrsf_document_number_len_check CHECK (char_length(document_number) BETWEEN 3 AND 30),
  CONSTRAINT pqrsf_email_len_check           CHECK (char_length(email) BETWEEN 5 AND 254),
  CONSTRAINT pqrsf_phone_len_check           CHECK (char_length(phone) BETWEEN 5 AND 30),
  CONSTRAINT pqrsf_subject_len_check         CHECK (char_length(subject) BETWEEN 3 AND 200),
  CONSTRAINT pqrsf_details_len_check         CHECK (char_length(details) BETWEEN 10 AND 5000)
);

ALTER TABLE public.pqrsf
  ADD CONSTRAINT pqrsf_radicado_key UNIQUE (radicado);

CREATE INDEX idx_pqrsf_profile_id ON public.pqrsf (profile_id) WHERE profile_id IS NOT NULL;
CREATE INDEX idx_pqrsf_order_id   ON public.pqrsf (order_id)   WHERE order_id IS NOT NULL;
CREATE INDEX idx_pqrsf_status     ON public.pqrsf (status);
CREATE INDEX idx_pqrsf_created_at ON public.pqrsf (created_at DESC);
-- Búsqueda del Panel Admin (radicado exacto, o nombre/correo del
-- solicitante). trgm para el ILIKE parcial, igual que los índices de
-- búsqueda de orders (20260916010000).
CREATE INDEX idx_pqrsf_radicado_trgm ON public.pqrsf USING gin (radicado gin_trgm_ops);
CREATE INDEX idx_pqrsf_full_name_trgm ON public.pqrsf USING gin (full_name gin_trgm_ops);
CREATE INDEX idx_pqrsf_email_trgm ON public.pqrsf USING gin (email gin_trgm_ops);

COMMENT ON TABLE public.pqrsf IS 'Solicitudes PQRSF enviadas desde /contacto. Radicado autogenerado (pqrsf_radicado_seq + trigger), inmutable salvo `status`. Sin RLS de escritura pública: se crean SOLO vía create_pqrsf (SECURITY DEFINER); el admin gestiona vía policy is_admin().';
COMMENT ON COLUMN public.pqrsf.radicado IS 'Formato PQRS-MDC-0001, generado exclusivamente por el sistema (trigger pqrsf_set_radicado desde pqrsf_radicado_seq). Nunca editable ni reutilizable. Espejo del formato en lib/pqrsf/pqrsf_radicado.ts.';
COMMENT ON COLUMN public.pqrsf.profile_id IS 'NULL para solicitudes de visitantes sin cuenta. Nunca un profile_id sintético. Lo fija create_pqrsf desde auth.uid(), jamás desde un parámetro.';
COMMENT ON COLUMN public.pqrsf.order_id IS 'Pedido relacionado, si la solicitud lo referencia y pertenece al usuario autenticado (create_pqrsf lo verifica). NULL en cualquier otro caso.';
COMMENT ON COLUMN public.pqrsf.case_type IS 'Slug estable: peticion | queja | reclamo | sugerencia | felicitacion. Etiquetas en lib/pqrsf/pqrsf_constants.ts.';
COMMENT ON COLUMN public.pqrsf.status IS 'recibida (inicial) | en_revision | en_gestion | respondida | cerrada. Solo lo cambia un admin (RLS + trigger de inmutabilidad).';


-- ============================================================
-- 3. Radicado: generación + inmutabilidad
-- ============================================================
-- Genera SIEMPRE desde la secuencia, ignorando cualquier valor que venga
-- en el INSERT (un cliente no puede elegir ni reservar su radicado).
CREATE OR REPLACE FUNCTION public.set_pqrsf_radicado()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.radicado := 'PQRS-MDC-' || lpad(nextval('public.pqrsf_radicado_seq')::text, 4, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pqrsf_set_radicado ON public.pqrsf;
CREATE TRIGGER pqrsf_set_radicado
BEFORE INSERT ON public.pqrsf
FOR EACH ROW
EXECUTE FUNCTION public.set_pqrsf_radicado();

-- Tras la creación, lo ÚNICO que puede cambiar es `status` (y `updated_at`,
-- que lo mueve set_updated_at). Cualquier otro cambio — radicado,
-- identidad del solicitante, contenido del caso, relaciones, created_at —
-- se rechaza sin importar quién lo ejecute (admin, service_role, REST).
-- Así "el admin solo cambia el estado" queda garantizado a nivel de tabla.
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
     OR NEW.order_id     IS DISTINCT FROM OLD.order_id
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
    RAISE EXCEPTION 'Una PQRSF solo admite cambios de estado: el radicado, los datos del solicitante y el contenido del caso son inmutables';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS pqrsf_prevent_non_status_change ON public.pqrsf;
CREATE TRIGGER pqrsf_prevent_non_status_change
BEFORE UPDATE ON public.pqrsf
FOR EACH ROW
EXECUTE FUNCTION public.prevent_pqrsf_non_status_change();

-- updated_at automático (función compartida, ver 20260727000001).
DROP TRIGGER IF EXISTS set_pqrsf_updated_at ON public.pqrsf;
CREATE TRIGGER set_pqrsf_updated_at
BEFORE UPDATE ON public.pqrsf
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- 4. RLS
-- ============================================================
ALTER TABLE public.pqrsf ENABLE ROW LEVEL SECURITY;

-- Admin: gestión completa (listar, ver detalle, cambiar estado). El
-- trigger de inmutabilidad de arriba acota ese "completa" a solo el
-- estado; RLS acota QUIÉN.
DROP POLICY IF EXISTS "admin manages all pqrsf" ON public.pqrsf;
CREATE POLICY "admin manages all pqrsf"
  ON public.pqrsf FOR ALL
  USING (public.is_admin())
  WITH CHECK (public.is_admin());

-- Cliente autenticado: puede LEER sus propias PQRSF (preparado para una
-- futura "consulta por radicado" desde Mi Cuenta — FASE 15). Nunca
-- insertar/actualizar/borrar: no hay policy para eso, así que el único
-- camino de creación es create_pqrsf (SECURITY DEFINER).
DROP POLICY IF EXISTS "customer sees own pqrsf" ON public.pqrsf;
CREATE POLICY "customer sees own pqrsf"
  ON public.pqrsf FOR SELECT
  USING (profile_id IS NOT NULL AND profile_id = auth.uid());


-- ============================================================
-- 5. create_pqrsf — única puerta de creación
-- ============================================================
-- SECURITY DEFINER: profile_id sale SIEMPRE de auth.uid() (NULL para
-- invitados), nunca de un parámetro, igual que create_checkout_order. La
-- relación con un pedido solo se guarda si ese pedido pertenece al usuario
-- autenticado — un invitado, o un usuario apuntando al pedido de otro,
-- termina con order_id NULL (nunca falla por eso: la PQRSF se crea igual).
-- Validaciones de dominio (enum de case_type/document_type, no-vacíos):
-- segunda capa sobre lo que ya valida la app en lib/pqrsf/pqrsf_validation.ts
-- — nunca se confía solo en el navegador.
CREATE OR REPLACE FUNCTION public.create_pqrsf(
  p_full_name        TEXT,
  p_document_type    TEXT,
  p_document_number  TEXT,
  p_email            TEXT,
  p_phone            TEXT,
  p_case_type        TEXT,
  p_reason           TEXT,
  p_subject          TEXT,
  p_details          TEXT,
  p_order_id         UUID DEFAULT NULL
)
RETURNS TABLE (id UUID, radicado TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id  UUID := auth.uid();
  v_order_id    UUID := NULL;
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

  -- Solo se vincula un pedido REAL del usuario autenticado (nunca de otro,
  -- nunca para invitados). Si no matchea, v_order_id queda NULL y la PQRSF
  -- se crea igual — la relación es opcional.
  IF p_order_id IS NOT NULL AND v_profile_id IS NOT NULL THEN
    SELECT o.id INTO v_order_id
    FROM public.orders o
    WHERE o.id = p_order_id AND o.profile_id = v_profile_id;
  END IF;

  INSERT INTO public.pqrsf (
    profile_id, order_id, full_name, document_type, document_number,
    email, phone, case_type, reason, subject, details
  ) VALUES (
    v_profile_id, v_order_id, v_full_name, p_document_type, v_doc_number,
    v_email, v_phone, p_case_type, v_reason, v_subject, v_details
  )
  -- pqrsf.id / pqrsf.radicado calificados a propósito: RETURNS TABLE (id,
  -- radicado) crea variables OUT con esos nombres, visibles en toda la
  -- función — sin calificar, el RETURNING sería ambiguo (mismo detalle que
  -- documentó 20260816000000 para create_checkout_order).
  RETURNING pqrsf.id, pqrsf.radicado INTO v_id, v_radicado;

  RETURN QUERY SELECT v_id, v_radicado;
END;
$$;

COMMENT ON FUNCTION public.create_pqrsf IS 'Única vía de creación de una PQRSF. SECURITY DEFINER: profile_id = auth.uid() (NULL para invitados), order_id solo si el pedido es del usuario autenticado. Devuelve id + radicado (este último lo pone el trigger pqrsf_set_radicado).';

REVOKE ALL ON FUNCTION public.create_pqrsf(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_pqrsf(TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, UUID) TO anon, authenticated;

COMMIT;
