-- ============================================================
-- Migration: payment_attempts — intentos de pago con Wompi
-- ============================================================
-- Contexto:
--   Integración de Wompi (pasarela de pagos). Regla central del feature:
--   un pedido de Madcarmo (`orders`) solo debe existir cuando Wompi
--   confirmó que el pago fue aprobado — nunca antes (ni al llegar al
--   checkout, ni al hacer click en "Pagar", ni al ser redirigido a Wompi).
--
--   Eso choca con cómo funciona hoy `payment`: es un hijo estricto de
--   `orders` — create_checkout_order siempre inserta orders + order_items +
--   payment juntos, en la misma transacción, y todo el panel admin
--   (getAdminOrdersPage/getAdminOrder en lib/services/orders_service.ts)
--   asume que cada fila de `payment` corresponde a un pedido real ya
--   existente (join implícito por order_id, nunca NULL en la práctica). Se
--   podría relajar esa invariante (order_id nullable en payment) para
--   reutilizarla como "intento", pero eso arrastra riesgo a código de admin
--   que el requisito pide no tocar salvo lo estrictamente necesario.
--
--   Por eso esta tabla nueva, mínima: representa el intento de pago ANTES
--   de que exista un pedido real. Guarda un snapshot YA PRECIADO
--   server-side (mismo cálculo de precio real que create_checkout_order
--   hace hoy — ver 20260825010000_wompi_payment_rpcs.sql) para que, al
--   aprobarse el pago, crear el pedido sea una inserción directa desde ese
--   snapshot, sin volver a confiar en nada que mande el navegador ni
--   recalcular contra precios/promociones que pudieron cambiar entre el
--   momento en que el cliente fue enviado a pagar y el momento en que Wompi
--   confirma — el monto cobrado por Wompi (fijado por la firma de
--   integridad al iniciar el checkout) y el total del pedido deben ser
--   exactamente el mismo número.
--
-- Alcance:
--   1. Tabla payment_attempts: referencia única no adivinable, estado del
--      intento (dominio propio, distinto de payment.status), snapshot de
--      checkout ya preciado, monto/moneda enviados a Wompi, datos de la
--      transacción de Wompi (id/status/payload crudo, para auditoría), y
--      el order_id que se llena únicamente al aprobarse.
--   2. Sin policies de RLS que den acceso directo a anon/authenticated: la
--      tabla solo se lee/escribe desde funciones SECURITY DEFINER
--      (prepare_wompi_payment, finalize_wompi_payment_attempt,
--      get_wompi_payment_attempt_status — ver la migración siguiente) o
--      desde el cliente service_role (webhook). No hay ningún flujo que
--      necesite un SELECT/INSERT/UPDATE directo vía PostgREST.
-- ============================================================

BEGIN;

CREATE TABLE public.payment_attempts (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  -- No secuencial (a diferencia de orders.reference): esta referencia
  -- identifica el intento en la URL pública de retorno
  -- (/carrito/retorno?ref=...), así que no debe ser adivinable/enumerable.
  reference             TEXT NOT NULL UNIQUE,
  status                TEXT NOT NULL DEFAULT 'pending'
                           CHECK (status IN ('pending', 'approved', 'declined', 'voided', 'error')),
  -- NULL para invitados, mismo criterio que orders.profile_id (ver
  -- 20260807010000_guest_checkout.sql) — nunca un profile_id sintético.
  profile_id            UUID REFERENCES public.profiles(id),
  -- Snapshot completo y ya preciado del pedido a crear si el pago se
  -- aprueba: datos de comprador/destinatario/envío + items con
  -- unit_price/color/size/product_reference YA resueltos server-side +
  -- totales (subtotal/discount/newsletter_discount/
  -- newsletter_discount_percentage/shipping_cost/total). Ver la forma
  -- exacta en WompiCheckoutPayload (types/database.ts).
  checkout_payload      JSONB NOT NULL,
  amount_in_cents       BIGINT NOT NULL CHECK (amount_in_cents > 0),
  currency              CHAR(3) NOT NULL DEFAULT 'COP',
  wompi_transaction_id  TEXT,
  -- Último status crudo reportado por Wompi (APPROVED/DECLINED/PENDING/
  -- VOIDED/ERROR) — distinto de `status` (dominio propio de esta tabla,
  -- en minúsculas, ya normalizado).
  wompi_status          TEXT,
  -- Última respuesta cruda de Wompi (evento o consulta a la API),
  -- guardada para auditoría/depuración — nunca se usa para decidir nada,
  -- solo se lee.
  wompi_payload         JSONB,
  order_id              UUID REFERENCES public.orders(id),
  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at            TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.payment_attempts IS 'Intento de pago con Wompi, previo a la existencia de un pedido real. El pedido (orders) solo se crea cuando el intento pasa a status=approved (ver finalize_wompi_payment_attempt). Sin RLS pública: solo accesible vía funciones SECURITY DEFINER o el cliente service_role.';
COMMENT ON COLUMN public.payment_attempts.reference IS 'Referencia enviada a Wompi como `reference` y usada en la URL de retorno pública. Generada aleatoria (no secuencial) para que no sea adivinable/enumerable.';
COMMENT ON COLUMN public.payment_attempts.status IS 'Estado propio del intento de pago (pending/approved/declined/voided/error). Distinto del dominio de orders.status y de payment.status.';
COMMENT ON COLUMN public.payment_attempts.checkout_payload IS 'Snapshot completo y ya preciado (server-side, al momento de iniciar el pago) de todo lo necesario para crear orders + order_items si el pago se aprueba. Nunca se vuelve a recalcular contra precios/promociones vigentes al momento de aprobar: el monto cobrado por Wompi debe coincidir exactamente con el total de este snapshot.';
COMMENT ON COLUMN public.payment_attempts.order_id IS 'Pedido creado a partir de este intento, únicamente cuando status=approved. NULL mientras no se haya aprobado.';

CREATE UNIQUE INDEX idx_payment_attempts_wompi_transaction_id
  ON public.payment_attempts (wompi_transaction_id)
  WHERE wompi_transaction_id IS NOT NULL;

CREATE INDEX idx_payment_attempts_order_id ON public.payment_attempts (order_id);
CREATE INDEX idx_payment_attempts_status ON public.payment_attempts (status);

-- Reutiliza public.set_updated_at(), ya creada para categories/orders/
-- newsletter_settings.
CREATE TRIGGER set_payment_attempts_updated_at
BEFORE UPDATE ON public.payment_attempts
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.payment_attempts ENABLE ROW LEVEL SECURITY;

-- Sin policies: ninguna permisiva para anon/authenticated/service_role.
-- RLS habilitada + cero policies = nadie puede acceder vía PostgREST con
-- una session key; service_role SIGUE pudiendo acceder porque Supabase lo
-- exceptúa de RLS por diseño (mismo comportamiento ya documentado para
-- otras tablas de este proyecto). El acceso legítimo pasa exclusivamente
-- por las funciones SECURITY DEFINER de la migración siguiente.

COMMIT;
