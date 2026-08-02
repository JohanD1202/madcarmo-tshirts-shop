-- ============================================================
-- Migration: detalles finales de estructura — pedidos y pagos
-- ============================================================
-- Contexto:
--   Última migración de estructura sobre orders/payment antes de
--   implementar el checkout final, la integración con la pasarela de
--   pagos y el panel administrativo de pedidos. Completa detalles
--   puntuales que quedaron pendientes de
--   20260802000000_orders_payment_structure_improvement.sql — no
--   agrega tablas nuevas, no cambia la arquitectura, no toca RLS.
--
-- Alcance:
--   1. orders: `customer_phone` (comprador, distinto del destinatario
--      del envío en shipping_phone), `currency` pasa de TEXT a
--      CHAR(3) + CHECK de formato ISO 4217, `refunded_at` (solo el
--      campo, sin lógica de devoluciones).
--   2. payment: `merchant_reference` se renombra a `external_reference`
--      — decisión tomada explícitamente con el usuario: ambas
--      columnas describían el mismo rol ("referencia propia enviada
--      al proveedor antes de crear la transacción"), así que en vez
--      de agregar external_reference como columna nueva y quedar con
--      dos campos redundantes, se renombra la existente (conserva
--      datos e índice). `paid_by` se renombra a
--      `payment_method_detail` (nombre ambiguo -> detalle del método
--      de pago: visa/mastercard/pse/nequi/daviplata). Se agregan
--      `checkout_session_id` y `refunded_at`, nuevas.
--
-- No incluido a propósito (fuera de alcance de esta migración):
--   - Tabla shipment, tabla order_events, sistema de devoluciones,
--     lógica de Wompi, webhooks, correos, cambios de checkout: todo
--     eso es la implementación que esta migración deja preparada,
--     no algo que esta migración construya.
--   - payment.currency NO se toca: el usuario pidió el cambio a
--     CHAR(3) únicamente para orders.currency en esta ronda.
-- ============================================================

BEGIN;


-- ============================================================
-- 1. ORDERS
-- ============================================================

ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS customer_phone TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at    TIMESTAMPTZ;

COMMENT ON COLUMN public.orders.customer_phone IS 'Teléfono del comprador. Independiente de shipping_phone: quien recibe el pedido no siempre es quien compró';
COMMENT ON COLUMN public.orders.refunded_at    IS 'Momento en que el pedido fue reembolsado. NULL si nunca se reembolsó. Solo el campo: sin lógica de devoluciones todavía';

-- currency: TEXT -> CHAR(3). Guardado por tipo real en
-- information_schema (no solo por nombre) para que esta migración sea
-- segura de reintentar si ya se corrió antes. USING UPPER(currency)
-- normaliza cualquier valor existente antes del cast (hoy todas las
-- filas vienen de 20260802000000 con DEFAULT 'COP', así que el cast
-- es un no-op en la práctica, pero es correcto igual si hubiera datos
-- en minúscula).
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'currency'
  ) THEN
    IF NOT EXISTS (
      SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'orders' AND column_name = 'currency'
        AND data_type = 'character' AND character_maximum_length = 3
    ) THEN
      ALTER TABLE public.orders
        ALTER COLUMN currency TYPE CHAR(3) USING UPPER(currency)::CHAR(3),
        ALTER COLUMN currency SET DEFAULT 'COP',
        ALTER COLUMN currency SET NOT NULL;
    END IF;
  ELSE
    ALTER TABLE public.orders
      ADD COLUMN currency CHAR(3) NOT NULL DEFAULT 'COP';
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'orders_currency_iso4217_format'
  ) THEN
    ALTER TABLE public.orders
      ADD CONSTRAINT orders_currency_iso4217_format CHECK (currency ~ '^[A-Z]{3}$');
  END IF;
END $$;

COMMENT ON COLUMN public.orders.currency IS 'Código de moneda ISO 4217 (COP, USD, EUR...), siempre 3 letras mayúsculas (ver CHECK orders_currency_iso4217_format)';


-- ============================================================
-- 2. PAYMENT
-- ============================================================

-- 2.1 — merchant_reference -> external_reference (mismo rol, solo
-- cambia el nombre; ver justificación en la cabecera). El índice sin
-- nombre creado sobre merchant_reference en 20260726150000 sigue
-- funcionando después del RENAME (Postgres no rompe índices al
-- renombrar la columna que indexan) pero conserva el nombre viejo; se
-- renombra también por prolijidad, solo si existe con ese nombre.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment' AND column_name = 'merchant_reference'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment' AND column_name = 'external_reference'
  ) THEN
    ALTER TABLE public.payment RENAME COLUMN merchant_reference TO external_reference;
  END IF;

  IF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public' AND tablename = 'payment' AND indexname = 'payment_merchant_reference_idx'
  ) THEN
    ALTER INDEX public.payment_merchant_reference_idx RENAME TO payment_external_reference_idx;
  END IF;
END $$;

COMMENT ON COLUMN public.payment.external_reference IS 'Referencia propia (ej. orders.reference "ORD-000001") enviada al proveedor de pago antes de crear la transacción; permite relacionar el pedido con la transacción externa. Antes se llamaba merchant_reference';

-- 2.2 — paid_by -> payment_method_detail (nombre ambiguo: no
-- representa al comprador, sino el detalle del método de pago
-- reportado por el proveedor). RENAME conserva los valores existentes
-- sin transformación: es exactamente la migración de datos pedida.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment' AND column_name = 'paid_by'
  ) AND NOT EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment' AND column_name = 'payment_method_detail'
  ) THEN
    ALTER TABLE public.payment RENAME COLUMN paid_by TO payment_method_detail;
  END IF;
END $$;

COMMENT ON COLUMN public.payment.payment_method_detail IS 'Detalle del método de pago reportado por el proveedor (ej. visa, mastercard, pse, nequi, daviplata). Antes se llamaba paid_by';

-- 2.3 — columnas nuevas
ALTER TABLE public.payment
  ADD COLUMN IF NOT EXISTS checkout_session_id TEXT,
  ADD COLUMN IF NOT EXISTS refunded_at         TIMESTAMPTZ;

COMMENT ON COLUMN public.payment.checkout_session_id IS 'Identificador de la sesión de checkout generado por la pasarela (Wompi u otro proveedor) antes de completar la transacción';
COMMENT ON COLUMN public.payment.refunded_at         IS 'Momento en que el pago fue reembolsado. NULL si nunca se reembolsó';

-- checkout_session_id es una clave de búsqueda igual que
-- provider_transaction_id / external_reference (ambas ya indexadas):
-- se necesitará para retomar/verificar una sesión de checkout iniciada
-- con el proveedor antes de que exista una transacción confirmada.
CREATE INDEX IF NOT EXISTS idx_payment_checkout_session_id ON public.payment (checkout_session_id);


COMMIT;
