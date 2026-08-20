-- ============================================================
-- Migration: infraestructura de inventario y reservas — esquema (Fase 1)
-- ============================================================
-- Contexto:
--   Fase 1 de STOCK para Madcarmo. Alcance aprobado: SOLO camisetas
--   (tshirt_variants) — gorras y combos quedan explícitamente fuera (ver
--   secciones 23/24 de la especificación aprobada). Sin UI todavía: esta
--   migración es pura base de datos.
--
--   `tshirt_variants` (id, tshirt_id, color, size, available) ya
--   representa exactamente la unidad producto+talla+color pedida — es
--   tabla drift (nunca tuvo CREATE TABLE versionado) y esta migración NO
--   la toca ni la recrea. El inventario se relaciona por FK a
--   tshirt_variants.id desde una tabla nueva.
--
--   `tshirt_variants.available` sigue siendo, exactamente como hoy,
--   visibilidad de catálogo — nunca cantidad física. No se reutiliza para
--   nada de esto.
--
-- Alcance de este archivo:
--   1. `tshirt_variant_stock`: el registro físico por variante
--      (on_hand/reserved). disponible = on_hand - reserved se calcula al
--      leer, nunca se guarda una tercera columna redundante.
--   2. `stock_reservation_settings`: singleton (id=1), mismo patrón que
--      `newsletter_settings` — único lugar donde vive el TTL de reserva.
--   3. `stock_reservations`: header de una reserva, relación 1:1 con
--      `payment_attempts` (UNIQUE payment_attempt_id). Máquina de estados
--      active -> {consumed, released, expired}, con un trigger que
--      bloquea cualquier otra transición (ej. consumed -> active).
--   4. `stock_reservation_items`: líneas de la reserva. En esta fase
--      product_type solo admite 'tshirt' (CHECK explícito, se extiende
--      con un ALTER el día que se decida agregar otro tipo — mismo
--      mecanismo ya usado por order_items_product_type_check). variant_id
--      SÍ es una FK real a tshirt_variants (a diferencia de
--      order_items.variant_id, que es una referencia blanda porque debe
--      apuntar a tres tablas distintas): en esta fase no hay
--      polimorfismo que resolver, así que se prefiere la integridad
--      referencial real mientras sea posible.
--   5. `inventory_movements`: historial de movimientos. variant_id es
--      referencia blanda (sin FK) a propósito — a diferencia de
--      stock_reservation_items, esta tabla sí está pensada desde ya para
--      cubrir otros product_type en el futuro (restock/adjustment de
--      cualquier tipo de producto) sin requerir una migración de
--      esquema, el mismo criterio que ya usa order_items.variant_id.
--   6. RLS: mismo patrón que payment_attempts — RLS activado, sin
--      policies de escritura para nadie (ni admin): todo pasa por
--      funciones SECURITY DEFINER (ver migración siguiente) o
--      service_role. Se agrega únicamente SELECT para admin (is_admin()),
--      para depuración y para el futuro panel — nunca INSERT/UPDATE/
--      DELETE directo.
--   7. Backfill: una fila de tshirt_variant_stock por cada
--      tshirt_variants existente, con on_hand=0, reserved=0. Los
--      productos/pedidos actuales son de prueba (confirmado por el
--      negocio) — no se intenta inferir cantidades reales desde
--      `available`, pedidos ni carritos. on_hand=0 dejará
--      available=0 para TODAS las variantes hasta que se cargue
--      inventario real (Fase 2, panel Admin -> Stock, fuera de alcance
--      aquí).
--
--      IMPORTANTE — activación de stock: una variante SIN fila en
--      tshirt_variant_stock se trata como "todavía no rastreada" =
--      disponibilidad ilimitada (ver función reserve_tshirt_variant_stock
--      en la migración siguiente) — así el checkout no se rompe para
--      ningún producto el día que se ejecute esta migración. Como esta
--      migración SÍ crea una fila (on_hand=0) para cada variante
--      existente, técnicamente todas quedan "rastreadas" desde ya, y por
--      lo tanto con 0 unidades disponibles hasta que se cargue stock
--      real — esto es intencional (ver sección 3/25 de la especificación
--      aprobada), no un bug. Cualquier variante NUEVA que se cree después
--      de esta migración (vía el CRUD de Admin, que no inserta en
--      tshirt_variant_stock) sí nace "no rastreada" = ilimitada, hasta
--      que el futuro panel de Stock le cree su fila.
--
-- No incluido a propósito (ver especificación aprobada):
--   - cap_variant_stock / stock para gorras.
--   - Ningún cambio a `cap`, `cap_variants`, `combo*`.
--   - Ninguna función RPC (ver migración siguiente).
--   - Ningún cambio a prepare_wompi_payment/finalize_wompi_payment_attempt
--     (ver migración de integración).
--   - UI/panel de administración.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. TSHIRT_VARIANT_STOCK
-- ============================================================
CREATE TABLE public.tshirt_variant_stock (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  variant_id  UUID NOT NULL UNIQUE REFERENCES public.tshirt_variants(id) ON DELETE CASCADE,
  on_hand     INT NOT NULL CHECK (on_hand >= 0),
  reserved    INT NOT NULL DEFAULT 0 CHECK (reserved >= 0),
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT tshirt_variant_stock_reserved_le_on_hand CHECK (reserved <= on_hand)
);

COMMENT ON TABLE public.tshirt_variant_stock IS 'Inventario físico real por variante de camiseta (producto+talla+color, ver tshirt_variants). Autoridad final: on_hand y reserved. Disponible = on_hand - reserved, siempre calculado, nunca almacenado. Una variante SIN fila acá se trata como no rastreada todavía = disponibilidad ilimitada (ver reserve_tshirt_variant_stock) — así el checkout no se rompe mientras no se cargue inventario real (Fase 2).';
COMMENT ON COLUMN public.tshirt_variant_stock.on_hand IS 'Unidades físicas totales. Solo cambia al consumirse una reserva (venta) o, en fases futuras, por restock/devolución/ajuste manual desde Admin.';
COMMENT ON COLUMN public.tshirt_variant_stock.reserved IS 'Unidades actualmente bloqueadas por reservas activas (ver stock_reservations). Nunca se modifica directamente: solo vía reserve_tshirt_variant_stock / transition_stock_reservation.';

CREATE TRIGGER set_tshirt_variant_stock_updated_at
BEFORE UPDATE ON public.tshirt_variant_stock
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.tshirt_variant_stock ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin can view tshirt_variant_stock"
  ON public.tshirt_variant_stock FOR SELECT
  USING (public.is_admin());

-- Sin policies de INSERT/UPDATE/DELETE para nadie (ni admin): toda
-- escritura pasa por funciones SECURITY DEFINER (ver migración
-- siguiente), igual patrón que payment_attempts.


-- ============================================================
-- 2. STOCK_RESERVATION_SETTINGS — singleton, mismo patrón que
--    newsletter_settings
-- ============================================================
CREATE TABLE public.stock_reservation_settings (
  id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  reservation_minutes INT NOT NULL DEFAULT 15 CHECK (reservation_minutes > 0),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.stock_reservation_settings IS 'Fila única (id=1) con la configuración del tiempo de vida de una reserva de stock. Única fuente de verdad de reservation_minutes — leída por prepare_wompi_payment al crear una reserva. Mismo patrón singleton que newsletter_settings.';

CREATE TRIGGER set_stock_reservation_settings_updated_at
BEFORE UPDATE ON public.stock_reservation_settings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

INSERT INTO public.stock_reservation_settings (id, reservation_minutes) VALUES (1, 15);

ALTER TABLE public.stock_reservation_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin can view stock_reservation_settings"
  ON public.stock_reservation_settings FOR SELECT
  USING (public.is_admin());

-- Sin policy pública de lectura: a diferencia de newsletter_settings, el
-- TTL de reserva no lo necesita ningún flujo del navegador — solo lo lee
-- prepare_wompi_payment (SECURITY DEFINER, no depende de RLS). Sin
-- policies de escritura para nadie: cambiar el TTL es una operación de
-- administración que, si se expone alguna vez, debe pasar por una función
-- dedicada (fuera de alcance de esta fase), no por UPDATE directo.


-- ============================================================
-- 3. STOCK_RESERVATIONS — header, 1:1 con payment_attempts
-- ============================================================
CREATE TABLE public.stock_reservations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  payment_attempt_id  UUID NOT NULL UNIQUE REFERENCES public.payment_attempts(id) ON DELETE CASCADE,
  status              TEXT NOT NULL DEFAULT 'active'
                        CHECK (status IN ('active', 'consumed', 'released', 'expired')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at          TIMESTAMPTZ NOT NULL,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.stock_reservations IS 'Reserva de stock asociada 1:1 a un payment_attempt (UNIQUE payment_attempt_id: un intento de pago nunca tiene más de una reserva activa). Máquina de estados: active -> {consumed, released, expired} únicamente (ver trigger stock_reservations_enforce_transition) — consumed/released/expired son terminales, nunca vuelven a active.';
COMMENT ON COLUMN public.stock_reservations.expires_at IS 'Momento en que la reserva deja de ser válida si sigue en active. Calculado al crearla como NOW() + stock_reservation_settings.reservation_minutes. finalize_wompi_payment_attempt y release_expired_stock_reservations son quienes efectivamente la liberan cuando ya pasó.';

CREATE INDEX stock_reservations_status_expires_at_idx
  ON public.stock_reservations (status, expires_at)
  WHERE status = 'active';

CREATE TRIGGER set_stock_reservations_updated_at
BEFORE UPDATE ON public.stock_reservations
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ------------------------------------------------------------
-- Máquina de estados: bloquea cualquier transición que no sea
-- active -> {consumed, released, expired}.
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.enforce_stock_reservation_transition()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF OLD.status <> 'active' THEN
      RAISE EXCEPTION 'stock_reservations: transición inválida de % a % — % es un estado terminal', OLD.status, NEW.status, OLD.status;
    END IF;

    IF NEW.status NOT IN ('consumed', 'released', 'expired') THEN
      RAISE EXCEPTION 'stock_reservations: % no es un estado destino válido', NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_stock_reservation_transition IS 'Solo permite active -> {consumed, released, expired}. Cualquier otra transición (incluida consumed -> active) aborta la transacción.';

CREATE TRIGGER stock_reservations_enforce_transition
BEFORE UPDATE ON public.stock_reservations
FOR EACH ROW
EXECUTE FUNCTION public.enforce_stock_reservation_transition();

ALTER TABLE public.stock_reservations ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin can view stock_reservations"
  ON public.stock_reservations FOR SELECT
  USING (public.is_admin());

-- Sin policies de escritura para nadie: solo vía funciones SECURITY
-- DEFINER (prepare_wompi_payment, transition_stock_reservation) o
-- service_role.


-- ============================================================
-- 4. STOCK_RESERVATION_ITEMS — líneas de la reserva
-- ============================================================
CREATE TABLE public.stock_reservation_items (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reservation_id  UUID NOT NULL REFERENCES public.stock_reservations(id) ON DELETE CASCADE,
  -- Solo 'tshirt' en esta fase (ver contexto arriba). Extender a otro tipo
  -- es un ALTER de este CHECK, mismo mecanismo que ya usó
  -- order_items_product_type_check para sumar 'cap'/'combo'.
  product_type    TEXT NOT NULL CHECK (product_type IN ('tshirt')),
  -- FK real (no referencia blanda como order_items.variant_id): en esta
  -- fase no hay polimorfismo que resolver, así que se prefiere la
  -- integridad referencial real mientras sea posible. ON DELETE RESTRICT:
  -- esta fila es historial de una reserva ya creada, nunca debe
  -- desaparecer silenciosamente porque alguien borre una variante.
  variant_id      UUID NOT NULL REFERENCES public.tshirt_variants(id) ON DELETE RESTRICT,
  quantity        INT NOT NULL CHECK (quantity > 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.stock_reservation_items IS 'Líneas de una stock_reservations: qué variante y cuántas unidades bloquea. product_type = tshirt únicamente en esta fase.';

CREATE INDEX stock_reservation_items_reservation_id_idx ON public.stock_reservation_items (reservation_id);
CREATE INDEX stock_reservation_items_variant_id_idx ON public.stock_reservation_items (variant_id);

ALTER TABLE public.stock_reservation_items ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin can view stock_reservation_items"
  ON public.stock_reservation_items FOR SELECT
  USING (public.is_admin());


-- ============================================================
-- 5. INVENTORY_MOVEMENTS — historial (sin panel visual todavía)
-- ============================================================
CREATE TABLE public.inventory_movements (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  -- Referencia blanda a propósito (sin FK), a diferencia de
  -- stock_reservation_items: esta tabla ya está pensada para cubrir otros
  -- product_type en el futuro (restock/adjustment de gorras, por ejemplo)
  -- sin requerir una migración de esquema — mismo criterio que
  -- order_items.variant_id. Validado únicamente dentro de las funciones
  -- SECURITY DEFINER que insertan acá, nunca por una FK ni por el cliente
  -- (RLS sin policies de escritura, ver abajo).
  variant_id      UUID NOT NULL,
  product_type    TEXT NOT NULL CHECK (product_type IN ('tshirt')),
  movement_type   TEXT NOT NULL CHECK (movement_type IN ('sale', 'restock', 'return', 'adjustment')),
  -- Delta real aplicado a on_hand (negativo en sale/adjustment de salida,
  -- positivo en restock/return). SIN CHECK <> 0 a propósito: una venta
  -- sobre una variante ya totalmente agotada (on_hand ya en 0 al momento
  -- de aprobar el pago — ver transition_stock_reservation, que nunca
  -- bloquea la creación del pedido por falta de stock) produce
  -- legítimamente un delta de 0 unidades reales descontadas, y ese es
  -- justo el caso con más valor de auditoría para dejar registrado (nota
  -- explica que fue sobreventa), no uno para rechazar.
  quantity_delta  INT NOT NULL,
  order_id        UUID REFERENCES public.orders(id) ON DELETE SET NULL,
  reservation_id  UUID REFERENCES public.stock_reservations(id) ON DELETE SET NULL,
  created_by      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  note            TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.inventory_movements IS 'Historial de movimientos de inventario. En esta fase solo se insertan filas movement_type=sale, generadas automáticamente al consumir una reserva (ver transition_stock_reservation). restock/return/adjustment quedan preparados para Fase 2 (panel Admin -> Stock, devoluciones), sin RPC ni UI todavía para generarlos.';
COMMENT ON COLUMN public.inventory_movements.created_by IS 'Admin responsable del movimiento, cuando aplica (ej. un ajuste manual futuro). NULL para movimientos generados por el sistema (ej. sale, que sale de un webhook de Wompi sin sesión de usuario).';

CREATE INDEX inventory_movements_variant_id_idx ON public.inventory_movements (variant_id, product_type);
CREATE INDEX inventory_movements_order_id_idx ON public.inventory_movements (order_id);
CREATE INDEX inventory_movements_reservation_id_idx ON public.inventory_movements (reservation_id);

ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;

CREATE POLICY "admin can view inventory_movements"
  ON public.inventory_movements FOR SELECT
  USING (public.is_admin());

-- Sin policies de escritura para nadie: solo vía transition_stock_reservation
-- (SECURITY DEFINER) en esta fase.


-- ============================================================
-- 6. BACKFILL — una fila de stock por cada variante existente
-- ============================================================
-- Productos/pedidos actuales son de prueba (confirmado por el negocio):
-- no se infiere ninguna cantidad real desde `available`, order_items ni
-- carritos. on_hand=0 para todas: dejará available=0 hasta que se cargue
-- inventario real vía el futuro panel Admin -> Stock (Fase 2). Idempotente
-- (ON CONFLICT DO NOTHING): reintentar esta migración no duplica filas.
INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved)
SELECT tv.id, 0, 0
FROM public.tshirt_variants tv
ON CONFLICT (variant_id) DO NOTHING;

COMMIT;
