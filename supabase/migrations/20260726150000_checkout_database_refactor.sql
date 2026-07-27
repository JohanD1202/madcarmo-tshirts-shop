-- ============================================================
-- Migration: checkout database refactor
-- ============================================================
-- Contexto:
--   Preparación del modelo de datos para pedidos reales y pasarela de
--   pagos (Wompi / Mercado Pago / Stripe), antes de implementar la
--   lógica de checkout server-side. Migración puramente aditiva sobre
--   el esquema vivo (no recrea tablas, no borra datos).
--
-- Alcance:
--   1. Regulariza el drift de `categories` (existe en producción sin
--      migración versionada), incluyendo RLS y policies si faltan.
--   2. Arquitectura de promociones independiente: promotions,
--      promotion_products, coupons (con soporte para 'free_shipping'
--      y tope de descuento en cupones). Solo esquema, sin lógica de
--      aplicación de descuentos todavía.
--   3. profiles: nombre legal segmentado + documento de identidad
--      (document_number único), necesarios para PSE/Wompi y
--      facturación.
--   4. orders: soporta "recoger en tienda" (antes era físicamente
--      imposible por los NOT NULL en shipping_*), desglose
--      subtotal/discount/shipping_cost (NOT NULL DEFAULT 0), datos
--      del destinatario, y referencia opcional a coupon aplicado. Se
--      agrega también `profile_id` (NOT NULL tras backfill) como
--      reemplazo directo del join a `customer`.
--   5. order_status_history: nueva tabla + dos triggers (AFTER INSERT
--      y AFTER UPDATE OF status) para registrar la evolución de cada
--      pedido automáticamente.
--   6. order_items: congela nombre/color/talla/imagen del producto al
--      momento de la compra (antes solo se congelaba el precio).
--   7. payment: generaliza columnas que estaban implícitamente atadas
--      a Mercado Pago para soportar múltiples proveedores.
--   8. shipping_rates: permite desactivar una tarifa sin borrarla.
--   9. customer: FASE 1 únicamente. Se agrega orders.profile_id, se
--      hace backfill desde customer, y las policies de
--      orders/order_items/payment dejan de depender del join a
--      `customer`. La tabla `customer`, su columna `orders.customer_id`
--      y sus policies actuales NO se eliminan en esta migración:
--      app/admin/page.tsx todavía consulta `customer` directamente y
--      debe adaptarse antes de una FASE 2 que sí haga el DROP.
--
-- No incluido a propósito (fuera de alcance de esta migración):
--   - Tabla `addresses` independiente (sin funcionalidad que la use).
--   - `tshirt_variants` no gana columna de stock: el negocio produce
--     bajo pedido, `available` sigue representando solo visibilidad.
--   - Lógica de aplicación de promociones/cupones (validación,
--     cálculo, expiración) — solo el esquema.
--   - DROP de `public.customer` (queda para una FASE 2 posterior).
-- ============================================================

BEGIN;

-- Salvaguarda: uuid_generate_v4() (usado como DEFAULT en todas las
-- tablas de este archivo, igual que en el resto del esquema) requiere
-- la extensión uuid-ossp. Ya está habilitada en producción, pero se
-- re-declara con IF NOT EXISTS para que esta migración no dependa
-- silenciosamente de ese estado previo y sea segura de ejecutar
-- también contra un proyecto Supabase nuevo.
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";


-- ============================================================
-- 1. REGULARIZAR DRIFT: categories
-- ============================================================
-- `categories` ya existe en producción (created_at, name, slug) pero
-- nunca tuvo una migración versionada. Se agrega con IF NOT EXISTS
-- para no romper el entorno actual y para que entornos nuevos puedan
-- recrear el esquema completo solo con las migraciones.
--
-- RLS y policies se regularizan también, pero de forma defensiva: no
-- podemos inspeccionar desde aquí si ya existen (fueron creadas a
-- mano en algún momento, igual que la tabla). Habilitar RLS ya
-- habilitado es un no-op seguro. Las policies se crean dentro de un
-- DO block que verifica pg_policies antes de cada CREATE POLICY, así
-- que si ya existen (con este mismo nombre) no se duplican ni fallan.
-- Si en producción ya existiera una policy equivalente con OTRO
-- nombre, esto agregaría una policy permisiva redundante (Postgres
-- combina policies permisivas del mismo comando con OR) — inofensivo,
-- pero vale la pena auditar los nombres reales en producción luego.
-- ============================================================

CREATE TABLE IF NOT EXISTS public.categories (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name       TEXT NOT NULL,
  slug       TEXT NOT NULL UNIQUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.categories ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'categories' AND policyname = 'anyone can view categories'
  ) THEN
    CREATE POLICY "anyone can view categories"
      ON public.categories FOR SELECT
      USING (TRUE);
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_policies
    WHERE schemaname = 'public' AND tablename = 'categories' AND policyname = 'only admin manages categories'
  ) THEN
    CREATE POLICY "only admin manages categories"
      ON public.categories FOR ALL
      USING (public.is_admin());
  END IF;
END $$;


-- ============================================================
-- 2. PROMOCIONES — solo esquema, sin lógica de aplicación
-- ============================================================
-- Arquitectura independiente de `tshirt`: una promoción no es una
-- columna de precio rebajado en el producto, sino una entidad propia
-- que se asocia a productos vía `promotion_products`. Esto permite
-- que un mismo producto participe en varias campañas a lo largo del
-- tiempo sin perder histórico, y que "Sale" sea una vista filtrada
-- por promociones activas en vez de un flag permanente en `tshirt`.
--
-- discount_type incluye 'free_shipping' además de 'percentage' y
-- 'fixed_amount': una promoción/cupón de envío gratis no descuenta
-- del precio del producto sino de shipping_cost: la lógica de
-- aplicación (todavía no implementada) decidirá qué campo tocar según
-- este valor.
-- ============================================================

CREATE TABLE public.promotions (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  name           TEXT NOT NULL,
  description    TEXT,
  discount_type  TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed_amount', 'free_shipping')),
  discount_value NUMERIC(10,2) NOT NULL CHECK (discount_value >= 0),
  starts_at      TIMESTAMPTZ,
  ends_at        TIMESTAMPTZ,
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT promotions_percentage_max CHECK (discount_type <> 'percentage' OR discount_value <= 100)
);

COMMENT ON TABLE public.promotions IS 'Campañas de descuento automático por producto (ej. Sale). Sin lógica de aplicación todavía.';

CREATE TABLE public.promotion_products (
  id           UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  promotion_id UUID NOT NULL REFERENCES public.promotions(id) ON DELETE CASCADE,
  tshirt_id    UUID NOT NULL REFERENCES public.tshirt(id) ON DELETE CASCADE,
  UNIQUE (promotion_id, tshirt_id)
);

CREATE INDEX ON public.promotion_products (tshirt_id);

CREATE TABLE public.coupons (
  id                UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  code              TEXT NOT NULL UNIQUE,
  description       TEXT,
  discount_type     TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed_amount', 'free_shipping')),
  discount_value    NUMERIC(10,2) NOT NULL CHECK (discount_value >= 0),
  max_discount      NUMERIC(10,2) CHECK (max_discount >= 0),
  min_order_amount  NUMERIC(10,2) CHECK (min_order_amount >= 0),
  max_uses          INT CHECK (max_uses > 0),
  used_count        INT NOT NULL DEFAULT 0 CHECK (used_count >= 0),
  starts_at         TIMESTAMPTZ,
  expires_at        TIMESTAMPTZ,
  active            BOOLEAN NOT NULL DEFAULT TRUE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT coupons_percentage_max CHECK (discount_type <> 'percentage' OR discount_value <= 100)
);

COMMENT ON TABLE public.coupons IS 'Cupones de descuento por código. Sin lógica de validación/canje todavía.';
COMMENT ON COLUMN public.coupons.max_discount IS 'Tope absoluto del descuento en pesos, relevante sobre todo para discount_type = percentage (ej. 20% hasta $50.000)';

ALTER TABLE public.promotions        ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotion_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.coupons           ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view active promotions"
  ON public.promotions FOR SELECT
  USING (active = TRUE);

CREATE POLICY "admin manages all promotions"
  ON public.promotions FOR ALL
  USING (public.is_admin());

CREATE POLICY "anyone can view active promotion products"
  ON public.promotion_products FOR SELECT
  USING (
    EXISTS (
      SELECT 1 FROM public.promotions p
      WHERE p.id = promotion_id AND p.active = TRUE
    )
  );

CREATE POLICY "admin manages all promotion products"
  ON public.promotion_products FOR ALL
  USING (public.is_admin());

-- Cupones no tienen policy pública de lectura: no existe todavía un
-- flujo seguro de validación de código en checkout. Solo admin.
CREATE POLICY "admin manages all coupons"
  ON public.coupons FOR ALL
  USING (public.is_admin());


-- ============================================================
-- 3. PROFILES — nombre legal segmentado + documento de identidad
-- ============================================================
-- Necesario para PSE/Wompi (exigen tipo y número de documento en la
-- transacción) y para facturación electrónica (nombre segmentado).
-- Todo nullable: no hay backfill posible para usuarios existentes.
-- `address` y `phone` no se tocan (sin cambios, ver informe).
--
-- document_number es UNIQUE: identifica a una persona real y no debe
-- repetirse entre perfiles. Nullable + UNIQUE es seguro en Postgres
-- (múltiples NULL no violan la restricción), así que no rompe los
-- perfiles existentes que aún no lo tienen.
-- ============================================================

ALTER TABLE public.profiles
  ADD COLUMN first_name        TEXT,
  ADD COLUMN second_name       TEXT,
  ADD COLUMN last_name         TEXT,
  ADD COLUMN second_last_name  TEXT,
  ADD COLUMN document_type     TEXT CHECK (document_type IN ('CC', 'CE', 'NIT', 'PPT', 'PA')),
  ADD COLUMN document_number   TEXT UNIQUE;


-- ============================================================
-- 4. ORDERS
-- ============================================================

-- 4.1 — profile_id: reemplazo directo del join a `customer` (ver
-- sección 9, FASE 1). Se agrega nullable, se backfillea desde
-- `customer`, y luego se fija NOT NULL: orders.customer_id ya es
-- NOT NULL y referencia una fila de customer que a su vez tiene
-- profile_id NOT NULL (garantizado por la integridad referencial
-- existente), así que tras el UPDATE ninguna fila puede quedar con
-- profile_id NULL — es seguro exigirlo desde ya.
ALTER TABLE public.orders
  ADD COLUMN profile_id UUID REFERENCES public.profiles(id);

CREATE INDEX ON public.orders (profile_id);

UPDATE public.orders o
SET profile_id = c.profile_id
FROM public.customer c
WHERE c.id = o.customer_id
  AND o.profile_id IS NULL;

-- Validación defensiva: el razonamiento de arriba ("ningún pedido
-- puede quedar sin profile_id") depende de que la integridad
-- referencial customer_id -> customer -> profile_id se haya mantenido
-- siempre en producción. Si por cualquier motivo (fila huérfana,
-- edición manual, migración previa incompleta) quedara algún pedido
-- sin profile_id, preferimos abortar la migración completa con un
-- mensaje explícito en vez de que el SET NOT NULL falle más abajo con
-- un error genérico de Postgres, o peor, que el ALTER COLUMN tenga
-- éxito por casualidad y deje el sistema en un estado inconsistente.
DO $$
DECLARE
  orphan_count INT;
BEGIN
  SELECT COUNT(*) INTO orphan_count
  FROM public.orders
  WHERE profile_id IS NULL;

  IF orphan_count > 0 THEN
    RAISE EXCEPTION 'Migración abortada: % pedido(s) quedaron sin profile_id después del backfill desde customer. Revisa pedidos huérfanos (customer_id inválido o customer sin profile_id) antes de reintentar esta migración.', orphan_count;
  END IF;
END $$;

ALTER TABLE public.orders
  ALTER COLUMN profile_id SET NOT NULL;

-- 4.2 — soporte real para "recoger en tienda". Hoy shipping_address y
-- shipping_city son NOT NULL, lo que hace físicamente imposible
-- representar un pedido de recogida (CheckoutDeliveryMethod ya
-- incluye 'pickup' en el checkout). Se libera el NOT NULL y se
-- reemplaza por un CHECK condicionado al método de entrega.
-- DEFAULT 'standard': hoy es el único flujo real (pickup es un valor
-- que el checkout ya modela pero que todavía no se puede completar en
-- la UI), así que es el valor correcto para cualquier inserción que
-- no lo especifique explícitamente.
ALTER TABLE public.orders
  ADD COLUMN delivery_method TEXT DEFAULT 'standard' CHECK (delivery_method IN ('standard', 'pickup')),
  ADD COLUMN shipping_department TEXT,
  ADD COLUMN shipping_complement TEXT,
  ADD COLUMN shipping_notes TEXT,
  ALTER COLUMN shipping_address DROP NOT NULL,
  ALTER COLUMN shipping_city DROP NOT NULL;

-- NOT VALID: shipping_department es una columna nueva, NULL en todas
-- las filas existentes (a diferencia de delivery_method, que por su
-- DEFAULT 'standard' sí queda poblado retroactivamente). Sin NOT
-- VALID, el escaneo de validación de ADD CONSTRAINT rechazaría
-- cualquier pedido legacy, porque shipping_department nunca tuvo
-- valor. Con NOT VALID no se valida el histórico, pero sí se exige
-- desde ya en todo INSERT/UPDATE nuevo.
ALTER TABLE public.orders
  ADD CONSTRAINT orders_shipping_required_unless_pickup CHECK (
    delivery_method = 'pickup'
    OR (shipping_address IS NOT NULL AND shipping_city IS NOT NULL AND shipping_department IS NOT NULL)
  ) NOT VALID;

-- 4.3 — datos del destinatario para PSE/Wompi y logística. No se
-- agrega recipient_phone: shipping_phone ya cumple ese rol.
-- recipient_document_number NO es UNIQUE (a diferencia de
-- profiles.document_number): la misma persona puede recibir varios
-- pedidos distintos, incluso a nombre de otro comprador.
ALTER TABLE public.orders
  ADD COLUMN recipient_name             TEXT,
  ADD COLUMN recipient_document_type    TEXT CHECK (recipient_document_type IN ('CC', 'CE', 'NIT', 'PPT', 'PA')),
  ADD COLUMN recipient_document_number  TEXT;

-- 4.4 — desglose de totales (hoy solo existe `total`). Corresponde a
-- CheckoutSummary (subtotal, discount, shippingCost, total) que el
-- checkout ya calcula en el cliente. NOT NULL DEFAULT 0: evita NULLs
-- en aritmética de reportes/facturación: una fila legacy sin desglose
-- se lee como "0 en cada componente", no como "desconocido".
ALTER TABLE public.orders
  ADD COLUMN subtotal      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (subtotal >= 0),
  ADD COLUMN discount      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (discount >= 0),
  ADD COLUMN shipping_cost NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (shipping_cost >= 0);

COMMENT ON COLUMN public.orders.subtotal IS 'Suma de order_items.unit_price * quantity, congelada al crear el pedido';
COMMENT ON COLUMN public.orders.discount IS 'Monto de descuento realmente aplicado (por cupón o promoción), congelado al crear el pedido';

-- 4.5 — referencia opcional al cupón aplicado (si lo hubo). El monto
-- real descontado vive en orders.discount, congelado; coupon_id es
-- solo trazabilidad de cuál cupón se usó.
ALTER TABLE public.orders
  ADD COLUMN coupon_id UUID REFERENCES public.coupons(id);


-- ============================================================
-- 5. ORDER_STATUS_HISTORY
-- ============================================================
-- Registra la evolución de cada pedido. Se llena automáticamente vía
-- dos triggers — uno para la creación, otro para cambios de status —
-- para no depender de que el código de aplicación recuerde insertar
-- manualmente.
-- ============================================================

CREATE TABLE public.order_status_history (
  id         UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  order_id   UUID NOT NULL REFERENCES public.orders(id) ON DELETE CASCADE,
  status     TEXT NOT NULL CHECK (status IN ('pending', 'confirmed', 'shipped', 'delivered', 'cancelled')),
  note       TEXT,
  changed_by UUID REFERENCES public.profiles(id),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ON public.order_status_history (order_id, created_at);

ALTER TABLE public.order_status_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "customer sees own order status history"
  ON public.order_status_history FOR SELECT
  USING (
    order_id IN (
      SELECT id FROM public.orders WHERE profile_id = auth.uid()
    )
  );

CREATE POLICY "admin manages all order status history"
  ON public.order_status_history FOR ALL
  USING (public.is_admin());

-- Una sola función, reutilizada por los dos triggers: el cuerpo es
-- idéntico (insertar el status actual de NEW); lo que cambia es
-- cuándo se disparan.
CREATE OR REPLACE FUNCTION public.log_order_status_history()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER SET search_path = public
AS $$
BEGIN
  INSERT INTO public.order_status_history (order_id, status, changed_by)
  VALUES (NEW.id, NEW.status, auth.uid());

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS log_order_status_history_insert ON public.orders;
DROP TRIGGER IF EXISTS log_order_status_history_update ON public.orders;

-- Dispara en cada creación de pedido, registrando el status inicial.
CREATE TRIGGER log_order_status_history_insert
AFTER INSERT ON public.orders
FOR EACH ROW EXECUTE FUNCTION public.log_order_status_history();

-- Dispara solo cuando `status` participa del UPDATE (UPDATE OF status)
-- y solo si el valor realmente cambió (WHEN), evitando entradas
-- duplicadas cuando se actualiza otra columna del pedido.
CREATE TRIGGER log_order_status_history_update
AFTER UPDATE OF status ON public.orders
FOR EACH ROW
WHEN (NEW.status IS DISTINCT FROM OLD.status)
EXECUTE FUNCTION public.log_order_status_history();

COMMENT ON FUNCTION public.log_order_status_history IS 'Registra en order_status_history la creación de cada pedido y cada cambio de status';


-- ============================================================
-- 6. ORDER_ITEMS — congelar datos del producto al momento de compra
-- ============================================================
-- Hoy solo unit_price está congelado. Si un admin renombra una
-- camiseta, cambia el nombre de un color o borra una imagen después
-- de que se vendió, el historial de pedidos mostraría datos actuales
-- en vez de los que el cliente compró. Mismo principio que ya se
-- aplica a orders.shipping_address ("frozen at order creation").
-- ============================================================

ALTER TABLE public.order_items
  ADD COLUMN product_name TEXT,
  ADD COLUMN color        TEXT,
  ADD COLUMN size         TEXT,
  ADD COLUMN image_url    TEXT;

COMMENT ON COLUMN public.order_items.product_name IS 'Nombre de la camiseta congelado al momento de compra, independiente de ediciones futuras';
COMMENT ON COLUMN public.order_items.color        IS 'Color de la variante congelado al momento de compra';
COMMENT ON COLUMN public.order_items.size         IS 'Talla de la variante congelada al momento de compra';
COMMENT ON COLUMN public.order_items.image_url    IS 'Imagen principal del producto congelada al momento de compra';


-- ============================================================
-- 7. PAYMENT — generalizar para multi-proveedor
-- ============================================================
-- external_reference y metadata ya cumplían el rol de
-- provider_transaction_id y webhook_payload, pero con nombres y
-- comentarios atados a Mercado Pago. Se renombran (sin costo: no hay
-- código en el repo que consulte la tabla payment todavía) y se
-- agregan merchant_reference (referencia propia, generada ANTES de
-- crear la transacción, que Wompi/Stripe piden como idempotency key)
-- y provider_response (respuesta síncrona de creación, distinta del
-- webhook async que llega después).
-- ============================================================

-- Los RENAME se envuelven en un chequeo de information_schema (a
-- diferencia de los ADD COLUMN de este archivo, que son seguros por
-- definición porque los nombres son nuevos): un RENAME sí depende de
-- que exista una columna origen con ese nombre exacto. Si la columna
-- ya fue renombrada antes (reintento) o el entorno difiere del
-- esquema documentado, este bloque no falla — simplemente no hace
-- nada, dejando la columna en el nombre final esperado.
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment' AND column_name = 'external_reference'
  ) THEN
    ALTER TABLE public.payment RENAME COLUMN external_reference TO provider_transaction_id;
  END IF;

  IF EXISTS (
    SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'payment' AND column_name = 'metadata'
  ) THEN
    ALTER TABLE public.payment RENAME COLUMN metadata TO webhook_payload;
  END IF;
END $$;

ALTER TABLE public.payment ALTER COLUMN provider DROP DEFAULT;

ALTER TABLE public.payment
  ADD COLUMN merchant_reference TEXT,
  ADD COLUMN provider_response  JSONB;

CREATE INDEX ON public.payment (provider_transaction_id);
CREATE INDEX ON public.payment (merchant_reference);

COMMENT ON COLUMN public.payment.provider_transaction_id IS 'ID de transacción asignado por el proveedor (Wompi/Mercado Pago/Stripe), recibido después de iniciar el pago';
COMMENT ON COLUMN public.payment.merchant_reference       IS 'Referencia propia generada antes de crear la transacción; usada como idempotency key con el proveedor';
COMMENT ON COLUMN public.payment.provider_response         IS 'Respuesta síncrona del proveedor al crear la transacción, para depurar pagos que fallan antes de recibir webhook';
COMMENT ON COLUMN public.payment.webhook_payload            IS 'Payload completo de la notificación webhook del proveedor, para auditoría';


-- ============================================================
-- 8. SHIPPING_RATES — permitir desactivar sin borrar
-- ============================================================
-- orders.shipping_rate_id no tiene ON DELETE, así que hoy Postgres ya
-- impide borrar una tarifa referenciada por algún pedido — pero eso
-- también bloquea borrar tarifas nunca usadas. Mismo patrón que
-- tshirt_variants.available: desactivar en vez de borrar.
-- ============================================================

ALTER TABLE public.shipping_rates
  ADD COLUMN active BOOLEAN NOT NULL DEFAULT TRUE;

CREATE OR REPLACE FUNCTION public.get_shipping_rate(
  p_department TEXT,
  p_city       TEXT
)
RETURNS TABLE (
  id             UUID,
  cost           NUMERIC,
  estimated_time TEXT
)
LANGUAGE sql STABLE
AS $$
  SELECT id, cost, estimated_time
  FROM public.shipping_rates
  WHERE department = p_department
    AND (city = p_city OR city IS NULL)
    AND active = TRUE
  ORDER BY city NULLS LAST
  LIMIT 1;
$$;


-- ============================================================
-- 9. CUSTOMER — FASE 1 (sin eliminar la tabla todavía)
-- ============================================================
-- Se reescriben las policies de orders/order_items/payment para
-- depender de orders.profile_id en vez de un join a `customer`. La
-- tabla `customer`, la columna orders.customer_id y sus policies
-- actuales quedan intactas: app/admin/page.tsx todavía hace
-- `.from('customer')` para el contador de clientes del dashboard, y
-- ese código debe adaptarse antes de una FASE 2 que sí elimine la
-- tabla (fuera de alcance de esta migración).
--
-- Se usa DROP POLICY IF EXISTS + CREATE POLICY en vez de ALTER
-- POLICY: ALTER POLICY exige que exista una policy con ese nombre
-- EXACTO o falla la migración completa. DROP POLICY IF EXISTS nunca
-- falla (exista o no la policy previa), así que esta sección no
-- depende de que los nombres originales de las policies coincidan
-- exactamente con lo documentado. La lógica resultante de cada
-- policy es idéntica a la que tenían las ALTER POLICY originales.
-- ============================================================

DROP POLICY IF EXISTS "customer sees own orders" ON public.orders;
CREATE POLICY "customer sees own orders"
  ON public.orders FOR SELECT
  USING (profile_id = auth.uid());

DROP POLICY IF EXISTS "customer creates orders" ON public.orders;
CREATE POLICY "customer creates orders"
  ON public.orders FOR INSERT
  WITH CHECK (profile_id = auth.uid());

DROP POLICY IF EXISTS "customer sees own order items" ON public.order_items;
CREATE POLICY "customer sees own order items"
  ON public.order_items FOR SELECT
  USING (
    order_id IN (
      SELECT id FROM public.orders WHERE profile_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "customer inserts own order items" ON public.order_items;
CREATE POLICY "customer inserts own order items"
  ON public.order_items FOR INSERT
  WITH CHECK (
    order_id IN (
      SELECT id FROM public.orders WHERE profile_id = auth.uid()
    )
  );

DROP POLICY IF EXISTS "customer sees own payment" ON public.payment;
CREATE POLICY "customer sees own payment"
  ON public.payment FOR SELECT
  USING (
    order_id IN (
      SELECT id FROM public.orders WHERE profile_id = auth.uid()
    )
  );


COMMIT;
