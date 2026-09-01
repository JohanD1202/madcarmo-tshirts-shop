-- ============================================================
-- Migration: sistema de devoluciones (returns / return_items /
-- return_status_history) + bucket de evidencias
-- ============================================================
-- Contexto:
--   Un cliente autenticado puede solicitar la devolución de productos de un
--   pedido YA ENTREGADO desde "Mi Cuenta -> Devoluciones". Cada solicitud
--   nace con un número propio (DEV-MDC-0001), un ciclo de estados
--   forward-only que gestiona el Panel Admin, y su historial de cambios de
--   estado.
--
--   Diseño calcado del sistema PQRSF (20261007000000 / 20261008000000) y de
--   orders (20260802000000 / 20260823000000) — NO se inventa ningún
--   mecanismo nuevo:
--     - numero: SEQUENCE + trigger BEFORE INSERT + trigger de inmutabilidad
--       + UNIQUE. Mismo patrón EXACTO que pqrsf.radicado y orders.reference.
--       El formato "DEV-MDC-0001" se genera SOLO en Postgres. Espejo (solo
--       display / tests) en lib/returns/return_constants.ts.
--     - status: CHECK con nombre explícito + trigger forward-only
--       (returns_prevent_status_regression). Mismo criterio que
--       pqrsf_prevent_status_regression / ORDER_STATUS_TRANSITIONS.
--     - RLS: la tabla NO tiene policy de INSERT para anon/authenticated. La
--       ÚNICA vía de creación es create_return (SECURITY DEFINER), igual que
--       create_pqrsf / create_checkout_order. El cliente autenticado puede
--       LEER sus propias devoluciones; el admin gestiona vía is_admin().
--     - Inmutabilidad: un trigger BEFORE UPDATE deja cambiar SOLO el
--       conjunto de campos que el Panel Admin administra (status, notas,
--       datos de recogida, guía, resultado de inspección, datos de
--       reembolso). El número, la identidad del solicitante, el pedido y las
--       líneas quedan congelados tras la creación.
--     - Historial: trigger que registra cada cambio de status en
--       return_status_history (con previous_status). Mismo enfoque que
--       log_order_status_history para orders.
--
--   Regla de negocio central (validada AQUÍ, no solo en la app):
--     * El pedido pertenece al usuario autenticado.
--     * El pedido está en estado 'delivered'.
--     * Dentro de la ventana de 5 días hábiles desde delivered_at.
--     * Cada línea pedida existe en el pedido; la cantidad solicitada no
--       supera (cantidad comprada - cantidad ya en otra devolución no
--       rechazada).
--     * El producto NO es "Bajo Pedido" (tshirt.made_to_order /
--       cap.made_to_order). Los combos nunca contienen ítems made_to_order
--       (20261001000000), así que una línea 'combo' siempre pasa este filtro.
--
--   "Vale de devolución" (saldo a favor): NO se implementa en esta fase. El
--   único desenlace con dinero es el reembolso al medio de pago. El esquema
--   no crea ninguna tabla de saldo ni toca el flujo de pagos.
--
--   Adjuntos/evidencias: bucket de Storage 'return-evidence' (privado). El
--   cliente sube a return-evidence/<uid>/... y esas rutas se guardan en
--   return_item_evidence. El admin (is_admin()) puede leer todo el bucket.
-- ============================================================

BEGIN;

-- pg_trgm ya está instalado (búsqueda de orders / pqrsf). Inofensivo repetir.
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- ============================================================
-- 1. SEQUENCE del número de devolución
-- ============================================================
CREATE SEQUENCE IF NOT EXISTS public.return_number_seq;

-- ============================================================
-- 2. Helper: ¿`p_from` está dentro de `p_days` días hábiles (L-V) contados
--    hasta ahora? Sin calendario de festivos a propósito — el Estatuto del
--    Consumidor no los enumera y el admin tiene discrecionalidad para casos
--    de borde. Cuenta los días de lunes a viernes entre date(p_from) y la
--    fecha actual (inclusive el día de entrega como día 0).
-- ============================================================
CREATE OR REPLACE FUNCTION public.within_business_days(p_from TIMESTAMPTZ, p_days INT)
RETURNS BOOLEAN
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
  d          DATE;
  today      DATE := (now() AT TIME ZONE 'America/Bogota')::date;
  counted    INT := 0;
BEGIN
  IF p_from IS NULL THEN
    RETURN FALSE;
  END IF;

  d := (p_from AT TIME ZONE 'America/Bogota')::date;
  IF d > today THEN
    RETURN TRUE; -- entrega registrada "en el futuro": nunca vencido
  END IF;

  -- Avanza día a día desde el día siguiente a la entrega, contando hábiles.
  d := d + 1;
  WHILE d <= today LOOP
    IF EXTRACT(ISODOW FROM d) < 6 THEN
      counted := counted + 1;
    END IF;
    d := d + 1;
  END LOOP;

  RETURN counted <= p_days;
END;
$$;

COMMENT ON FUNCTION public.within_business_days IS 'TRUE si p_from está dentro de p_days días hábiles (lun-vie, zona America/Bogota, sin festivos) contados hasta hoy. Usado por create_return para la ventana de solicitud de devolución.';

-- ============================================================
-- 3. TABLA public.returns
-- ============================================================
CREATE TABLE public.returns (
  id                 UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  -- Lo asigna SIEMPRE el trigger set_return_number (BEFORE INSERT) desde la
  -- secuencia — cualquier valor entrante se ignora.
  number             TEXT NOT NULL,

  -- Pedido de origen. RESTRICT: no se borra un pedido con devoluciones
  -- asociadas (registro histórico/contable). profile_id se congela desde
  -- auth.uid() dentro de create_return (nunca desde un parámetro).
  order_id           UUID NOT NULL REFERENCES public.orders(id) ON DELETE RESTRICT,
  profile_id         UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,

  -- Contacto congelado al momento de la solicitud (mismo criterio que
  -- orders.customer_*): la solicitud debe poder leerse aunque el perfil
  -- cambie después.
  customer_name      TEXT NOT NULL,
  customer_email     TEXT NOT NULL,
  customer_phone     TEXT NOT NULL,

  -- Datos de recogida que confirma/ingresa el cliente (paso 6 del flujo).
  pickup_address     TEXT NOT NULL,
  pickup_city        TEXT NOT NULL,
  pickup_department  TEXT NOT NULL,
  pickup_notes       TEXT NOT NULL DEFAULT '',

  -- Ciclo de vida (Panel Admin). Nace en 'solicitud_recibida'.
  status             TEXT NOT NULL DEFAULT 'solicitud_recibida',

  -- Campos que el admin va completando a lo largo del flujo. Todos
  -- opcionales: se llenan en su etapa correspondiente.
  admin_notes        TEXT NOT NULL DEFAULT '',
  pickup_scheduled_at TIMESTAMPTZ,
  tracking_number    TEXT,
  carrier_info       TEXT,
  received_at        TIMESTAMPTZ,
  inspection_result  TEXT,            -- 'aceptada' | 'no_aceptada' | NULL
  inspection_notes   TEXT NOT NULL DEFAULT '',
  refund_amount      NUMERIC(10,2) CHECK (refund_amount IS NULL OR refund_amount >= 0),
  refund_method      TEXT,
  refund_reference   TEXT,
  refunded_at        TIMESTAMPTZ,

  created_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT returns_status_check CHECK (status IN (
    'solicitud_recibida',
    'en_revision',
    'informacion_adicional_requerida',
    'aprobada',
    'recogida_pendiente',
    'en_transito',
    'recibida',
    'en_inspeccion',
    'aceptada',
    'no_aceptada',
    'reembolso_pendiente',
    'reembolsada',
    'rechazada',
    'cerrada'
  )),
  CONSTRAINT returns_inspection_result_check
    CHECK (inspection_result IS NULL OR inspection_result IN ('aceptada', 'no_aceptada')),
  CONSTRAINT returns_customer_name_len_check  CHECK (char_length(customer_name) BETWEEN 2 AND 150),
  CONSTRAINT returns_customer_email_len_check CHECK (char_length(customer_email) BETWEEN 5 AND 254),
  CONSTRAINT returns_pickup_address_len_check CHECK (char_length(pickup_address) BETWEEN 3 AND 300)
);

ALTER TABLE public.returns ADD CONSTRAINT returns_number_key UNIQUE (number);

CREATE INDEX idx_returns_order_id    ON public.returns (order_id);
CREATE INDEX idx_returns_profile_id  ON public.returns (profile_id);
CREATE INDEX idx_returns_status      ON public.returns (status);
CREATE INDEX idx_returns_created_at  ON public.returns (created_at DESC);
CREATE INDEX idx_returns_number_trgm ON public.returns USING gin (number gin_trgm_ops);
CREATE INDEX idx_returns_customer_name_trgm ON public.returns USING gin (customer_name gin_trgm_ops);
CREATE INDEX idx_returns_customer_email_trgm ON public.returns USING gin (customer_email gin_trgm_ops);

COMMENT ON TABLE public.returns IS 'Solicitudes de devolución de un pedido entregado. Número autogenerado (return_number_seq + trigger), inmutable salvo el conjunto de campos que administra el Panel Admin (status, notas, recogida, guía, inspección, reembolso). Sin RLS de escritura pública: se crean SOLO vía create_return (SECURITY DEFINER).';
COMMENT ON COLUMN public.returns.number IS 'Formato DEV-MDC-0001, generado exclusivamente por el sistema (trigger set_return_number desde return_number_seq). Nunca editable ni reutilizable.';
COMMENT ON COLUMN public.returns.status IS 'Flujo forward-only: solicitud_recibida -> en_revision -> (informacion_adicional_requerida) -> aprobada -> recogida_pendiente -> en_transito -> recibida -> en_inspeccion -> aceptada|no_aceptada -> reembolso_pendiente -> reembolsada -> cerrada. rechazada es terminal-hacia-cerrada. Ver RETURN_STATUS_TRANSITIONS en lib/returns/return_constants.ts y el trigger returns_prevent_status_regression.';

-- ============================================================
-- 4. TABLA public.return_items
-- ============================================================
CREATE TABLE public.return_items (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  return_id      UUID NOT NULL REFERENCES public.returns(id) ON DELETE CASCADE,
  -- Referencia BLANDA a order_items.id (mismo criterio que
  -- order_items.variant_id: sin FK). Se usa para el cálculo de "cantidad ya
  -- devuelta" y para trazar la línea original.
  order_item_id  UUID NOT NULL,

  -- Snapshot del producto (para que la solicitud se lea sin joins y
  -- sobreviva a cambios de catálogo).
  product_type   TEXT NOT NULL,
  product_name   TEXT NOT NULL,
  color          TEXT NOT NULL DEFAULT '',
  size           TEXT NOT NULL DEFAULT '',
  image_url      TEXT NOT NULL DEFAULT '',
  unit_price     NUMERIC(10,2) NOT NULL CHECK (unit_price >= 0),
  quantity       INT NOT NULL CHECK (quantity > 0),

  -- Motivo por línea (paso 4 del flujo). Slug estable + detalle libre.
  reason         TEXT NOT NULL,
  reason_detail  TEXT NOT NULL DEFAULT '',

  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT return_items_reason_check CHECK (reason IN (
    'talla_incorrecta',
    'color_incorrecto',
    'producto_equivocado',
    'producto_averiado',
    'defecto_fabrica',
    'no_cumple_descripcion',
    'retracto',
    'otro'
  ))
);

CREATE INDEX idx_return_items_return_id     ON public.return_items (return_id);
CREATE INDEX idx_return_items_order_item_id ON public.return_items (order_item_id);

COMMENT ON TABLE public.return_items IS 'Líneas de una solicitud de devolución. order_item_id: referencia blanda a order_items.id (sin FK, igual que order_items.variant_id). Snapshot de producto congelado. `reason`: slug estable (ver RETURN_REASON_OPTIONS en lib/returns/return_constants.ts).';

-- ============================================================
-- 5. TABLA public.return_item_evidence
-- ============================================================
-- Rutas de objetos en el bucket privado 'return-evidence'. Una fila por
-- foto. Se borra en cascada con la línea / la devolución.
CREATE TABLE public.return_item_evidence (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  return_item_id  UUID NOT NULL REFERENCES public.return_items(id) ON DELETE CASCADE,
  storage_path    TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_return_item_evidence_item ON public.return_item_evidence (return_item_id);

COMMENT ON TABLE public.return_item_evidence IS 'Fotos de evidencia de una línea de devolución. storage_path apunta al bucket privado return-evidence (prefijo <uid>/...). Se lee firmando URLs desde el servidor.';

-- ============================================================
-- 6. TABLA public.return_status_history
-- ============================================================
CREATE TABLE public.return_status_history (
  id               UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  return_id        UUID NOT NULL REFERENCES public.returns(id) ON DELETE CASCADE,
  status           TEXT NOT NULL,
  previous_status  TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX idx_return_status_history_return_id ON public.return_status_history (return_id, created_at);

COMMENT ON TABLE public.return_status_history IS 'Bitácora de cambios de estado de una devolución (la escribe sola el trigger log_return_status_history). Append-only.';

-- ============================================================
-- 7. Número: generación + inmutabilidad + updated_at
-- ============================================================
CREATE OR REPLACE FUNCTION public.set_return_number()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.number := 'DEV-MDC-' || lpad(nextval('public.return_number_seq')::text, 4, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS returns_set_number ON public.returns;
CREATE TRIGGER returns_set_number
BEFORE INSERT ON public.returns
FOR EACH ROW
EXECUTE FUNCTION public.set_return_number();

-- Tras la creación SOLO puede cambiar el conjunto de campos que el Panel
-- Admin administra. Todo lo demás (número, identidad, pedido, contacto,
-- datos de recogida del cliente, created_at) queda congelado, sin importar
-- quién ejecute el UPDATE.
CREATE OR REPLACE FUNCTION public.prevent_returns_frozen_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.number           IS DISTINCT FROM OLD.number
     OR NEW.id            IS DISTINCT FROM OLD.id
     OR NEW.order_id      IS DISTINCT FROM OLD.order_id
     OR NEW.profile_id    IS DISTINCT FROM OLD.profile_id
     OR NEW.customer_name IS DISTINCT FROM OLD.customer_name
     OR NEW.customer_email IS DISTINCT FROM OLD.customer_email
     OR NEW.customer_phone IS DISTINCT FROM OLD.customer_phone
     OR NEW.pickup_address     IS DISTINCT FROM OLD.pickup_address
     OR NEW.pickup_city        IS DISTINCT FROM OLD.pickup_city
     OR NEW.pickup_department   IS DISTINCT FROM OLD.pickup_department
     OR NEW.pickup_notes       IS DISTINCT FROM OLD.pickup_notes
     OR NEW.created_at    IS DISTINCT FROM OLD.created_at
  THEN
    RAISE EXCEPTION 'Una devolución solo admite cambios de gestión (estado, notas, recogida, guía, inspección, reembolso): el número, el solicitante, el pedido y los datos de la solicitud son inmutables';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS returns_prevent_frozen_change ON public.returns;
CREATE TRIGGER returns_prevent_frozen_change
BEFORE UPDATE ON public.returns
FOR EACH ROW
EXECUTE FUNCTION public.prevent_returns_frozen_change();

-- Flujo forward-only. Espejo de RETURN_STATUS_TRANSITIONS
-- (lib/returns/return_constants.ts) y del check de la Server Action
-- (lib/returns/return_status_rules.ts). Un UPDATE que no cambia el status no
-- se evalúa.
CREATE OR REPLACE FUNCTION public.prevent_returns_status_regression()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      (OLD.status = 'solicitud_recibida' AND NEW.status = 'en_revision') OR
      (OLD.status = 'en_revision' AND NEW.status IN ('informacion_adicional_requerida', 'aprobada', 'rechazada')) OR
      (OLD.status = 'informacion_adicional_requerida' AND NEW.status IN ('aprobada', 'rechazada')) OR
      (OLD.status = 'aprobada' AND NEW.status = 'recogida_pendiente') OR
      (OLD.status = 'recogida_pendiente' AND NEW.status = 'en_transito') OR
      (OLD.status = 'en_transito' AND NEW.status = 'recibida') OR
      (OLD.status = 'recibida' AND NEW.status = 'en_inspeccion') OR
      (OLD.status = 'en_inspeccion' AND NEW.status IN ('aceptada', 'no_aceptada')) OR
      (OLD.status = 'aceptada' AND NEW.status = 'reembolso_pendiente') OR
      (OLD.status = 'reembolso_pendiente' AND NEW.status = 'reembolsada') OR
      (OLD.status = 'reembolsada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'no_aceptada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'rechazada' AND NEW.status = 'cerrada')
    ) THEN
      RAISE EXCEPTION 'Transición de estado de devolución no permitida: % -> %. El flujo solo avanza.', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS returns_prevent_status_regression ON public.returns;
CREATE TRIGGER returns_prevent_status_regression
BEFORE UPDATE ON public.returns
FOR EACH ROW
EXECUTE FUNCTION public.prevent_returns_status_regression();

-- Bitácora automática de cambios de estado (INSERT inicial + cada UPDATE OF
-- status). Mismo enfoque que log_order_status_history.
CREATE OR REPLACE FUNCTION public.log_return_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN
    INSERT INTO public.return_status_history (return_id, status, previous_status)
    VALUES (NEW.id, NEW.status, NULL);
  ELSIF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.return_status_history (return_id, status, previous_status)
    VALUES (NEW.id, NEW.status, OLD.status);
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS returns_log_status_history_ins ON public.returns;
CREATE TRIGGER returns_log_status_history_ins
AFTER INSERT ON public.returns
FOR EACH ROW
EXECUTE FUNCTION public.log_return_status_history();

DROP TRIGGER IF EXISTS returns_log_status_history_upd ON public.returns;
CREATE TRIGGER returns_log_status_history_upd
AFTER UPDATE OF status ON public.returns
FOR EACH ROW
EXECUTE FUNCTION public.log_return_status_history();

-- updated_at automático (función compartida, ver 20260727000001).
DROP TRIGGER IF EXISTS set_returns_updated_at ON public.returns;
CREATE TRIGGER set_returns_updated_at
BEFORE UPDATE ON public.returns
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- 8. RLS
-- ============================================================
ALTER TABLE public.returns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_item_evidence ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.return_status_history ENABLE ROW LEVEL SECURITY;

-- Admin: gestión completa (el trigger de inmutabilidad acota QUÉ; RLS acota
-- QUIÉN).
DROP POLICY IF EXISTS "admin manages all returns" ON public.returns;
CREATE POLICY "admin manages all returns" ON public.returns FOR ALL
  USING (public.is_admin()) WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "admin reads all return_items" ON public.return_items;
CREATE POLICY "admin reads all return_items" ON public.return_items FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "admin reads all return_evidence" ON public.return_item_evidence;
CREATE POLICY "admin reads all return_evidence" ON public.return_item_evidence FOR SELECT
  USING (public.is_admin());

DROP POLICY IF EXISTS "admin reads all return_history" ON public.return_status_history;
CREATE POLICY "admin reads all return_history" ON public.return_status_history FOR SELECT
  USING (public.is_admin());

-- Cliente autenticado: LEE lo suyo (nunca escribe — no hay policy de
-- INSERT/UPDATE/DELETE; el único camino de creación es create_return).
DROP POLICY IF EXISTS "customer sees own returns" ON public.returns;
CREATE POLICY "customer sees own returns" ON public.returns FOR SELECT
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "customer sees own return_items" ON public.return_items;
CREATE POLICY "customer sees own return_items" ON public.return_items FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.returns r WHERE r.id = return_id AND r.profile_id = auth.uid()));

DROP POLICY IF EXISTS "customer sees own return_evidence" ON public.return_item_evidence;
CREATE POLICY "customer sees own return_evidence" ON public.return_item_evidence FOR SELECT
  USING (EXISTS (
    SELECT 1 FROM public.return_items ri
    JOIN public.returns r ON r.id = ri.return_id
    WHERE ri.id = return_item_id AND r.profile_id = auth.uid()
  ));

DROP POLICY IF EXISTS "customer sees own return_history" ON public.return_status_history;
CREATE POLICY "customer sees own return_history" ON public.return_status_history FOR SELECT
  USING (EXISTS (SELECT 1 FROM public.returns r WHERE r.id = return_id AND r.profile_id = auth.uid()));

-- ============================================================
-- 9. Storage: bucket privado 'return-evidence'
-- ============================================================
-- Mismo enfoque que campaign-media (20260813010000) pero PRIVADO.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
  'return-evidence',
  'return-evidence',
  FALSE,
  10485760, -- 10 MB por archivo
  ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- El cliente autenticado sube y lee SOLO dentro de su carpeta (<uid>/...).
DROP POLICY IF EXISTS "return evidence owner inserts" ON storage.objects;
CREATE POLICY "return evidence owner inserts" ON storage.objects FOR INSERT TO authenticated
  WITH CHECK (bucket_id = 'return-evidence' AND (storage.foldername(name))[1] = auth.uid()::text);

DROP POLICY IF EXISTS "return evidence owner reads" ON storage.objects;
CREATE POLICY "return evidence owner reads" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'return-evidence' AND (storage.foldername(name))[1] = auth.uid()::text);

-- El admin lee todo el bucket.
DROP POLICY IF EXISTS "return evidence admin reads" ON storage.objects;
CREATE POLICY "return evidence admin reads" ON storage.objects FOR SELECT TO authenticated
  USING (bucket_id = 'return-evidence' AND public.is_admin());

-- ============================================================
-- 10. get_returnable_order_items — lectura para el asistente (Mi Cuenta)
-- ============================================================
-- SECURITY DEFINER: verifica que el pedido sea del usuario autenticado y
-- esté 'delivered'. Devuelve cada línea con made_to_order resuelto y la
-- cantidad ya comprometida en otras devoluciones (no rechazadas). La app
-- decide con esto qué mostrar / habilitar; create_return vuelve a validar
-- todo de forma autoritativa.
CREATE OR REPLACE FUNCTION public.get_returnable_order_items(p_order_id UUID)
RETURNS TABLE (
  order_item_id     UUID,
  product_type      TEXT,
  product_id        UUID,
  product_name      TEXT,
  color             TEXT,
  size              TEXT,
  image_url         TEXT,
  unit_price        NUMERIC,
  quantity          INT,
  already_returned  INT,
  made_to_order     BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid    UUID := auth.uid();
  v_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT o.status INTO v_status
  FROM public.orders o
  WHERE o.id = p_order_id AND o.profile_id = v_uid;

  IF v_status IS NULL OR v_status <> 'delivered' THEN
    RETURN; -- pedido ajeno / inexistente / no entregado: sin filas
  END IF;

  RETURN QUERY
  SELECT
    oi.id,
    oi.product_type,
    oi.product_id,
    oi.product_name,
    COALESCE(oi.color, ''),
    COALESCE(oi.size, ''),
    COALESCE(oi.image_url, ''),
    oi.unit_price,
    oi.quantity,
    COALESCE((
      SELECT SUM(ri.quantity)::int
      FROM public.return_items ri
      JOIN public.returns r ON r.id = ri.return_id
      WHERE ri.order_item_id = oi.id AND r.status <> 'rechazada'
    ), 0),
    CASE oi.product_type
      WHEN 'tshirt' THEN COALESCE((SELECT t.made_to_order FROM public.tshirt t WHERE t.id = oi.product_id), FALSE)
      WHEN 'cap'    THEN COALESCE((SELECT c.made_to_order FROM public.cap c WHERE c.id = oi.product_id), FALSE)
      ELSE FALSE -- combos nunca contienen ítems made_to_order (20261001000000)
    END
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id
  ORDER BY oi.id;
END;
$$;

COMMENT ON FUNCTION public.get_returnable_order_items IS 'Líneas de un pedido ENTREGADO del usuario autenticado, con made_to_order resuelto y la cantidad ya comprometida en otras devoluciones no rechazadas. Solo lectura para el asistente de "Solicitar devolución". Sin match -> 0 filas.';

REVOKE ALL ON FUNCTION public.get_returnable_order_items(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_returnable_order_items(UUID) TO authenticated;

-- ============================================================
-- 11. create_return — única puerta de creación
-- ============================================================
-- p_items: JSONB array de { order_item_id, quantity, reason, reason_detail }.
-- p_evidence: JSONB object { "<order_item_id>": ["path1", "path2", ...] }.
-- SECURITY DEFINER: profile_id = auth.uid(); valida pedido, estado, ventana,
-- cantidades, made_to_order. Todo o nada (una sola transacción).
CREATE OR REPLACE FUNCTION public.create_return(
  p_order_id         UUID,
  p_items            JSONB,
  p_pickup_address   TEXT,
  p_pickup_city      TEXT,
  p_pickup_department TEXT,
  p_pickup_notes     TEXT DEFAULT '',
  p_evidence         JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (id UUID, number TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid        UUID := auth.uid();
  v_order      RECORD;
  v_return_id  UUID;
  v_number     TEXT;
  v_item       JSONB;
  v_oi         RECORD;
  v_qty        INT;
  v_reason     TEXT;
  v_detail     TEXT;
  v_already    INT;
  v_mto        BOOLEAN;
  v_ri_id      UUID;
  v_ev         JSONB;
  v_path       TEXT;
  v_name       TEXT;
  v_email      TEXT;
  v_phone      TEXT;
  v_valid_reasons TEXT[] := ARRAY['talla_incorrecta','color_incorrecto','producto_equivocado','producto_averiado','defecto_fabrica','no_cumple_descripcion','retracto','otro'];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para solicitar una devolución';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Debes seleccionar al menos un producto para devolver';
  END IF;

  IF TRIM(COALESCE(p_pickup_address, '')) = '' OR TRIM(COALESCE(p_pickup_city, '')) = ''
     OR TRIM(COALESCE(p_pickup_department, '')) = '' THEN
    RAISE EXCEPTION 'La dirección de recogida es obligatoria';
  END IF;

  -- Pedido del usuario, entregado, dentro de la ventana de 5 días hábiles.
  SELECT o.id, o.status, o.delivered_at, o.customer_name, o.customer_email, o.customer_phone
    INTO v_order
  FROM public.orders o
  WHERE o.id = p_order_id AND o.profile_id = v_uid;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'Solo puedes solicitar la devolución de un pedido entregado';
  END IF;
  IF NOT public.within_business_days(v_order.delivered_at, 5) THEN
    RAISE EXCEPTION 'El plazo para solicitar la devolución de este pedido (5 días hábiles desde la entrega) ya venció';
  END IF;

  v_name  := COALESCE(NULLIF(TRIM(v_order.customer_name), ''), 'Cliente');
  v_email := lower(COALESCE(NULLIF(TRIM(v_order.customer_email), ''), ''));
  v_phone := COALESCE(NULLIF(TRIM(v_order.customer_phone), ''), '');
  IF v_email = '' THEN
    RAISE EXCEPTION 'El pedido no tiene un correo asociado';
  END IF;

  INSERT INTO public.returns (
    order_id, profile_id, customer_name, customer_email, customer_phone,
    pickup_address, pickup_city, pickup_department, pickup_notes
  ) VALUES (
    p_order_id, v_uid, v_name, v_email, v_phone,
    TRIM(p_pickup_address), TRIM(p_pickup_city), TRIM(p_pickup_department), COALESCE(TRIM(p_pickup_notes), '')
  )
  RETURNING returns.id, returns.number INTO v_return_id, v_number;

  FOR v_item IN SELECT jsonb_array_elements(p_items)
  LOOP
    v_qty    := COALESCE((v_item->>'quantity')::int, 0);
    v_reason := COALESCE(v_item->>'reason', '');
    v_detail := COALESCE(TRIM(v_item->>'reason_detail'), '');

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'La cantidad a devolver debe ser mayor que cero';
    END IF;
    IF NOT (v_reason = ANY (v_valid_reasons)) THEN
      RAISE EXCEPTION 'Motivo de devolución inválido: %', v_reason;
    END IF;

    SELECT oi.id, oi.product_type, oi.product_id, oi.product_name, oi.color, oi.size,
           oi.image_url, oi.unit_price, oi.quantity
      INTO v_oi
    FROM public.order_items oi
    WHERE oi.id = (v_item->>'order_item_id')::uuid AND oi.order_id = p_order_id;

    IF v_oi.id IS NULL THEN
      RAISE EXCEPTION 'Uno de los productos no pertenece a este pedido';
    END IF;

    -- Bajo Pedido: nunca elegible.
    v_mto := CASE v_oi.product_type
      WHEN 'tshirt' THEN COALESCE((SELECT t.made_to_order FROM public.tshirt t WHERE t.id = v_oi.product_id), FALSE)
      WHEN 'cap'    THEN COALESCE((SELECT c.made_to_order FROM public.cap c WHERE c.id = v_oi.product_id), FALSE)
      ELSE FALSE
    END;
    IF v_mto THEN
      RAISE EXCEPTION 'El producto "%" es Bajo Pedido y no admite devolución', v_oi.product_name;
    END IF;

    -- Cantidad disponible = comprada - ya comprometida en devoluciones no rechazadas.
    SELECT COALESCE(SUM(ri.quantity), 0)::int INTO v_already
    FROM public.return_items ri
    JOIN public.returns r ON r.id = ri.return_id
    WHERE ri.order_item_id = v_oi.id AND r.status <> 'rechazada';

    IF v_qty > (v_oi.quantity - v_already) THEN
      RAISE EXCEPTION 'La cantidad a devolver de "%" supera lo disponible (comprado: %, ya en devolución: %)',
        v_oi.product_name, v_oi.quantity, v_already;
    END IF;

    INSERT INTO public.return_items (
      return_id, order_item_id, product_type, product_name, color, size,
      image_url, unit_price, quantity, reason, reason_detail
    ) VALUES (
      v_return_id, v_oi.id, v_oi.product_type, v_oi.product_name,
      COALESCE(v_oi.color, ''), COALESCE(v_oi.size, ''), COALESCE(v_oi.image_url, ''),
      v_oi.unit_price, v_qty, v_reason, v_detail
    )
    RETURNING return_items.id INTO v_ri_id;

    -- Evidencias de esta línea (si vienen). Solo rutas dentro de la carpeta
    -- del propio usuario.
    v_ev := p_evidence -> (v_item->>'order_item_id');
    IF v_ev IS NOT NULL AND jsonb_typeof(v_ev) = 'array' THEN
      FOR v_path IN SELECT jsonb_array_elements_text(v_ev)
      LOOP
        IF v_path LIKE (v_uid::text || '/%') THEN
          INSERT INTO public.return_item_evidence (return_item_id, storage_path)
          VALUES (v_ri_id, v_path);
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  RETURN QUERY SELECT v_return_id, v_number;
END;
$$;

COMMENT ON FUNCTION public.create_return IS 'Única vía de creación de una devolución. SECURITY DEFINER: profile_id = auth.uid(). Valida pedido propio, estado delivered, ventana de 5 días hábiles, cantidades vs compradas menos ya devueltas, y excluye productos Bajo Pedido. Devuelve id + number.';

REVOKE ALL ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;

COMMIT;
