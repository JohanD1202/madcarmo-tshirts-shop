-- ============================================================
-- Migration: mejora de estructura de pedidos y pagos
-- ============================================================
-- Contexto:
--   `orders`, `order_items`, `payment` y `order_status_history` cargan
--   drift acumulado desde antes de que este repo versionara migraciones
--   (ver 20260726150000_checkout_database_refactor.sql, que ya trabajó
--   sobre el mismo problema). Esta migración continúa esa línea:
--   ordena nombres de columnas, congela más contexto de negocio al
--   momento de la compra, y agrega una referencia corta y legible para
--   pedidos — todo puramente aditivo/renombrado sobre datos existentes,
--   sin recrear ninguna tabla.
--
-- Alcance:
--   1. orders: `date` -> `created_at`; se agregan datos del comprador
--      congelados (customer_name/email/document), moneda, y el ciclo
--      de vida completo del pedido (updated_at con trigger automático,
--      paid_at, delivered_at, cancelled_at).
--   2. orders.reference: referencia corta autogenerada `ORD-000001...`,
--      con el mismo contrato que `tshirt.reference` (ver
--      20260730000000_tshirt_reference_auto_generation.sql): única,
--      autogenerada por SEQUENCE + TRIGGER, de solo lectura, y que
--      nunca reutiliza un número aunque el pedido correspondiente se
--      elimine. Prefijo `ORD-` en vez de `MDC-` a propósito: `MDC-` ya
--      está reservado para `tshirt.reference` y reutilizarlo
--      colisionaría conceptualmente (¿un `MDC-000001` es una camiseta o
--      un pedido?), incluso si técnicamente son columnas de tablas
--      distintas y no chocarían como valores.
--   3. order_items: se agrega el vínculo real al producto
--      (product_id, sku, product_reference) SIN tocar los campos que
--      ya congelaban la variante comprada (product_name, color, size,
--      image_url, unit_price) — siguen siendo la fotografía de venta,
--      independiente de que el producto cambie o se elimine después.
--   4. payment: columnas para conciliación financiera real (moneda,
--      comisión del proveedor, monto neto, quién pagó, motivo de
--      fallo). No se toca nada de lo ya existente.
--   5. order_status_history: se agrega `previous_status`, poblado
--      automáticamente por el mismo trigger que ya escribe esta tabla
--      (log_order_status_history) — NULL en la creación del pedido
--      (no hay estado previo), OLD.status en cada cambio de estado.
--   6. Índices para los filtros/joins más comunes de pedidos y pagos,
--      creados solo si no existen ya (por nombre O por columna, para
--      no duplicar el índice sin nombre que orders(profile_id) ya
--      tiene desde la FASE 1).
--
-- No incluido a propósito:
--   - No se backfillea `paid_at`: ni `payment.status` ni
--     `order_status_history.status` (que solo admite pending/
--     confirmed/shipped/delivered/cancelled) tienen un valor 'paid'
--     inequívoco del que derivarlo con certeza. Queda en NULL para
--     pedidos históricos; el código de aplicación debe poblarlo hacia
--     adelante cuando se confirme el pago.
--   - No se backfillea `order_items.product_id/sku/product_reference`:
--     no existe hoy una columna en `order_items` que vincule de forma
--     confiable cada fila histórica con su `tshirt` de origen. Quedan
--     NULL para filas existentes; se poblarán en cada compra nueva.
-- ============================================================

BEGIN;


-- ============================================================
-- 1. ORDERS — renombrar `date`, agregar columnas
-- ============================================================

-- RENAME COLUMN no admite IF EXISTS: se envuelve en un chequeo de
-- information_schema (mismo patrón que el RENAME de
-- payment.external_reference en 20260726150000) para que esta
-- migración sea segura de reintentar si `date` ya fue renombrada antes.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'date'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'created_at'
  ) THEN
    ALTER TABLE public.orders RENAME COLUMN "date" TO created_at;
  END IF;
END $$;

-- Datos del comprador congelados al momento de la compra (mismo
-- principio que recipient_name/recipient_document_* en orders, y que
-- product_name/color/size en order_items): si el perfil cambia de
-- nombre o documento después, el pedido histórico sigue mostrando los
-- datos reales con los que se compró.
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_name     TEXT,
  ADD COLUMN IF NOT EXISTS customer_email    TEXT,
  ADD COLUMN IF NOT EXISTS customer_document TEXT,
  ADD COLUMN IF NOT EXISTS currency          TEXT NOT NULL DEFAULT 'COP',
  ADD COLUMN IF NOT EXISTS updated_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS paid_at           TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivered_at      TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS cancelled_at      TIMESTAMPTZ;

-- Backfill best-effort de customer_name/email/document desde
-- profiles + auth.users, vía orders.profile_id (NOT NULL desde la
-- FASE 1). NULLIF(...,'') evita guardar cadena vacía cuando ningún
-- campo de nombre está poblado en el perfil.
UPDATE public.orders o
SET
  customer_name     = COALESCE(o.customer_name, NULLIF(TRIM(CONCAT_WS(' ', p.first_name, p.second_name, p.last_name, p.second_last_name)), '')),
  customer_email    = COALESCE(o.customer_email, u.email),
  customer_document = COALESCE(o.customer_document, p.document_number)
FROM public.profiles p
JOIN auth.users u ON u.id = p.id
WHERE p.id = o.profile_id
  AND (o.customer_name IS NULL OR o.customer_email IS NULL OR o.customer_document IS NULL);

-- updated_at: backfill a created_at (no a NOW()) para que un pedido
-- histórico nunca modificado no aparente haberse actualizado justo
-- ahora por efecto de esta migración.
UPDATE public.orders
SET updated_at = created_at
WHERE updated_at IS NULL;

ALTER TABLE public.orders
  ALTER COLUMN updated_at SET NOT NULL,
  ALTER COLUMN updated_at SET DEFAULT NOW();

-- Backfill derivado del propio historial de estados ya registrado
-- (order_status_history): 'delivered'/'cancelled' son valores válidos
-- del CHECK de status, así que la primera vez que un pedido alcanzó
-- ese estado es una fecha real, no una suposición.
UPDATE public.orders o
SET delivered_at = h.first_at
FROM (
  SELECT order_id, MIN(created_at) AS first_at
  FROM public.order_status_history
  WHERE status = 'delivered'
  GROUP BY order_id
) h
WHERE h.order_id = o.id AND o.delivered_at IS NULL;

UPDATE public.orders o
SET cancelled_at = h.first_at
FROM (
  SELECT order_id, MIN(created_at) AS first_at
  FROM public.order_status_history
  WHERE status = 'cancelled'
  GROUP BY order_id
) h
WHERE h.order_id = o.id AND o.cancelled_at IS NULL;

COMMENT ON COLUMN public.orders.customer_name     IS 'Nombre completo del comprador congelado al momento de la compra, independiente de ediciones futuras del perfil';
COMMENT ON COLUMN public.orders.customer_email     IS 'Email del comprador congelado al momento de la compra';
COMMENT ON COLUMN public.orders.customer_document  IS 'Documento del comprador congelado al momento de la compra';
COMMENT ON COLUMN public.orders.updated_at         IS 'Actualizado automáticamente en cada modificación del pedido (ver trigger set_orders_updated_at)';
COMMENT ON COLUMN public.orders.paid_at            IS 'Momento en que se confirmó el pago. NULL hasta confirmación; no backfilleado para pedidos históricos (ver cabecera de esta migración)';
COMMENT ON COLUMN public.orders.delivered_at       IS 'Momento en que el pedido pasó a delivered. Backfilleado desde order_status_history para pedidos históricos';
COMMENT ON COLUMN public.orders.cancelled_at       IS 'Momento en que el pedido pasó a cancelled. Backfilleado desde order_status_history para pedidos históricos';


-- ============================================================
-- 2. ORDERS — referencia autogenerada (ORD-000001...)
-- ============================================================
-- Mismo contrato que tshirt.reference (ver
-- 20260730000000_tshirt_reference_auto_generation.sql): la SEQUENCE es
-- la única fuente de verdad del contador (nunca retrocede ni reutiliza
-- un valor, ni siquiera si el pedido se borra o el INSERT hace
-- rollback), un trigger BEFORE INSERT la asigna siempre desde la
-- secuencia (ignorando cualquier valor recibido en el INSERT), y un
-- trigger BEFORE UPDATE bloquea cualquier intento posterior de
-- cambiarla. Prefijo `ORD-` (ver cabecera) para no colisionar
-- conceptualmente con `MDC-`, ya reservado para productos.
-- ============================================================

CREATE SEQUENCE IF NOT EXISTS public.orders_reference_seq;

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS reference TEXT;

-- Backfill: una fila a la vez, en orden de creación, consumiendo la
-- secuencia real para que quede correctamente posicionada de cara al
-- primer pedido nuevo creado después de esta migración.
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN SELECT id FROM public.orders WHERE reference IS NULL ORDER BY created_at, id LOOP
    UPDATE public.orders
    SET reference = 'ORD-' || lpad(nextval('public.orders_reference_seq')::text, 6, '0')
    WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE public.orders
  ALTER COLUMN reference SET NOT NULL;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_reference_key'
  ) THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_reference_key UNIQUE (reference);
  END IF;
END $$;

COMMENT ON COLUMN public.orders.reference IS 'Identificador corto autogenerado (ORD-000001...), gestionado exclusivamente por el sistema. Nunca editable (ver triggers orders_set_reference / orders_prevent_reference_change) ni reutilizable (respaldado por orders_reference_seq, que nunca retrocede ni repite un valor).';

CREATE OR REPLACE FUNCTION public.set_orders_reference()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.reference := 'ORD-' || lpad(nextval('public.orders_reference_seq')::text, 6, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_set_reference ON public.orders;

CREATE TRIGGER orders_set_reference
BEFORE INSERT ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.set_orders_reference();

CREATE OR REPLACE FUNCTION public.prevent_orders_reference_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.reference IS DISTINCT FROM OLD.reference THEN
    RAISE EXCEPTION 'orders.reference no es editable: es generada y administrada exclusivamente por el sistema';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS orders_prevent_reference_change ON public.orders;

CREATE TRIGGER orders_prevent_reference_change
BEFORE UPDATE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.prevent_orders_reference_change();

-- updated_at automático en cada modificación. Reutiliza
-- public.set_updated_at(), ya creada en
-- 20260727000001_categories_seo_lifecycle.sql para categories.
DROP TRIGGER IF EXISTS set_orders_updated_at ON public.orders;

CREATE TRIGGER set_orders_updated_at
BEFORE UPDATE ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- 3. ORDER_ITEMS — vínculo real al producto
-- ============================================================
-- product_name/color/size/image_url/unit_price NO se tocan: siguen
-- siendo la fotografía de venta. product_id/sku/product_reference son
-- nuevos y complementarios: permiten navegar de vuelta al producto
-- real cuando todavía existe, sin depender de parsear product_name.
-- ON DELETE SET NULL: si la camiseta se elimina más adelante, el
-- pedido histórico conserva su fotografía (columnas congeladas) y
-- pierde solo el vínculo vivo.
-- ============================================================

ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS product_id       UUID REFERENCES public.tshirt(id) ON DELETE SET NULL,
  ADD COLUMN IF NOT EXISTS sku              TEXT,
  ADD COLUMN IF NOT EXISTS product_reference TEXT;

COMMENT ON COLUMN public.order_items.product_id        IS 'Vínculo vivo a tshirt.id, NULL si el producto fue eliminado después de la compra. No usar para historial: usar las columnas congeladas (product_name, color, size, image_url, unit_price)';
COMMENT ON COLUMN public.order_items.sku                IS 'SKU del producto/variante al momento de la compra';
COMMENT ON COLUMN public.order_items.product_reference   IS 'Copia congelada de tshirt.reference (MDC-0001...) al momento de la compra';

CREATE INDEX IF NOT EXISTS idx_order_items_product_id ON public.order_items (product_id);


-- ============================================================
-- 4. PAYMENT — conciliación financiera
-- ============================================================

ALTER TABLE public.payment
  ADD COLUMN IF NOT EXISTS currency        TEXT NOT NULL DEFAULT 'COP',
  ADD COLUMN IF NOT EXISTS provider_fee    NUMERIC(10,2) CHECK (provider_fee >= 0),
  ADD COLUMN IF NOT EXISTS net_amount      NUMERIC(10,2) CHECK (net_amount >= 0),
  ADD COLUMN IF NOT EXISTS paid_by         TEXT,
  ADD COLUMN IF NOT EXISTS failure_reason  TEXT;

COMMENT ON COLUMN public.payment.provider_fee    IS 'Comisión cobrada por el proveedor de pago (Wompi/Mercado Pago/Stripe) sobre esta transacción';
COMMENT ON COLUMN public.payment.net_amount      IS 'Monto neto recibido tras descontar provider_fee de amount';
COMMENT ON COLUMN public.payment.paid_by         IS 'Identificación de quién realizó el pago, cuando el proveedor la reporta (puede diferir del comprador del pedido)';
COMMENT ON COLUMN public.payment.failure_reason  IS 'Motivo reportado por el proveedor cuando el pago falla o se rechaza';


-- ============================================================
-- 5. ORDER_STATUS_HISTORY — previous_status automático
-- ============================================================
-- Se reutiliza la misma función que ya llenaba esta tabla
-- (log_order_status_history, ver 20260726150000): se le agrega
-- previous_status sin tocar su firma ni los triggers que la invocan.
-- TG_OP distingue el INSERT (creación del pedido, sin estado previo)
-- del UPDATE OF status (cambio real de estado).
-- ============================================================

ALTER TABLE public.order_status_history
  ADD COLUMN IF NOT EXISTS previous_status TEXT;

COMMENT ON COLUMN public.order_status_history.previous_status IS 'Status inmediatamente anterior al registrado en esta fila. NULL en la fila de creación del pedido (no hay estado previo)';

CREATE OR REPLACE FUNCTION public.log_order_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.order_status_history (order_id, status, previous_status, changed_by)
  VALUES (
    NEW.id,
    NEW.status,
    CASE WHEN TG_OP = 'UPDATE' THEN OLD.status ELSE NULL END,
    auth.uid()
  );

  RETURN NEW;
END;
$$;


-- ============================================================
-- 6. ÍNDICES — solo si no existen
-- ============================================================
-- Se verifica por columna (pg_indexes.indexdef), no solo por nombre:
-- orders(profile_id) ya tiene un índice sin nombre explícito desde
-- 20260726150000 (`CREATE INDEX ON public.orders (profile_id)`), y
-- crear uno nuevo con nombre distinto lo duplicaría silenciosamente.
-- ============================================================

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'orders' AND indexdef ILIKE '%(profile_id)%'
  ) THEN
    CREATE INDEX idx_orders_profile_id ON public.orders (profile_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'orders' AND indexdef ILIKE '%(status)%'
  ) THEN
    CREATE INDEX idx_orders_status ON public.orders (status);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'orders' AND indexdef ILIKE '%(created_at)%'
  ) THEN
    CREATE INDEX idx_orders_created_at ON public.orders (created_at);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'payment' AND indexdef ILIKE '%(status)%'
  ) THEN
    CREATE INDEX idx_payment_status ON public.payment (status);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'payment' AND indexdef ILIKE '%(order_id)%'
  ) THEN
    CREATE INDEX idx_payment_order_id ON public.payment (order_id);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'order_items' AND indexdef ILIKE '%(order_id)%'
  ) THEN
    CREATE INDEX idx_order_items_order_id ON public.order_items (order_id);
  END IF;
END $$;


COMMIT;
