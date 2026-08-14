-- ============================================================
-- Migration: descuento de primera compra para suscriptores del Newsletter
-- ============================================================
-- Contexto:
--   Todo suscriptor con Newsletter confirmado y activo tiene derecho a un
--   X% de descuento (hoy 20%, configurable desde Admin -> Promociones ->
--   Newsletter) en su primera compra pagada, sin cupón. "Primera compra"
--   significa: nunca antes tuvo un pedido con `payment.status = 'approved'`
--   — no "primera compra después de suscribirse". El descuento no se
--   acumula con una promoción de producto/categoría/etiqueta/género ya
--   vigente sobre el mismo item (ver lib/pricing/promotion_pricing.ts /
--   promotions_service.ts, que ya aplican esa misma regla de "no
--   encadenar descuentos" para promociones entre sí).
--
--   Reutiliza por completo lo que ya existe: `newsletter_subscribers`
--   (status = 'confirmed' = suscriptor activo, ver
--   20260819000000_newsletter_subscribers.sql), `orders`/`payment`
--   (historial de compra real), y `promotion_products`/`promotions`
--   (para decidir si un item ya tiene descuento). No se crea ningún
--   sistema de cupones ni una segunda tabla de Newsletter.
--
--   Seguridad — el checkout llama a create_checkout_order directamente
--   desde el navegador (no hay una capa de Server Action intermedia, ver
--   checkout_order_repository.ts), y ya ANTES de esta migración la función
--   confiaba tal cual en p_subtotal/p_discount/p_total y en
--   unit_price/color/size de cada item de p_items — el cliente podía
--   decidir cuánto se cobra con solo editar esos valores en el payload que
--   arma el navegador. Blindar SOLO el descuento Newsletter sobre esa base
--   habría sido una falsa sensación de seguridad (proteger un 20% sobre un
--   total que de todos modos se puede manipular no protege nada). Por eso
--   esta versión reconstruye TODO el precio del pedido server-side:
--     - subtotal:  SUM(tshirt.price REAL * quantity) — nunca p_subtotal.
--     - discount:  promociones de producto/categoría/etiqueta/género
--                  RECALCULADAS acá con la misma regla de "mejor precio,
--                  sin acumular" que computeDiscountedPrice en TypeScript
--                  — nunca p_discount, nunca el unit_price que manda el
--                  cliente.
--     - order_items.unit_price: precio final RECALCULADO (base con o sin
--                  la mejor promoción aplicable) — nunca el que manda el
--                  cliente.
--     - color/size: RECALCULADOS desde la variante real (tshirt_variants)
--                  — nunca los que manda el cliente (product_name/
--                  image_url siguen siendo snapshot confiado del cliente,
--                  como ya era: son cosméticos, no afectan el dinero).
--     - shipping_cost: 0, igual que hoy — no existe todavía ninguna lógica
--                  real de costos de envío en el proyecto (ver
--                  types/checkout.ts, CheckoutSummary.shippingCost = null
--                  "se calculará"); esta migración no la inventa.
--     - newsletter_discount: calculado igual que antes, pero ahora sobre
--                  el precio base REAL de cada item, no sobre uno confiado.
--     - total: SIEMPRE derivado de lo anterior, nunca de p_total.
--   p_subtotal/p_discount/p_total se SIGUEN recibiendo (misma firma de 19
--   parámetros, para no romper checkout_order_payload.ts /
--   checkout_order_repository.ts / types/database.ts) pero quedan
--   completamente ignorados para el cálculo — el cliente puede seguir
--   enviándolos (identifican qué mostraba la UI, útil solo para
--   depuración), pero ya no deciden cuánto se cobra.
-- ============================================================

BEGIN;


-- ============================================================
-- 1. NEWSLETTER_SETTINGS — configuración única y persistente del %
-- ============================================================
-- Tabla singleton (patrón `id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`):
-- una sola fila posible, así que "el porcentaje configurado" siempre es
-- una lectura sin ambigüedad (`WHERE id = 1`), sin necesitar un
-- ORDER BY/LIMIT ni preocuparse por duplicados. No se reutiliza/extiende
-- `promotions` (esto no es una campaña ni una promoción de producto, ver
-- requisito "no confundir con las campañas") ni se crea una tabla
-- genérica de "settings" que no existe hoy en el proyecto.
CREATE TABLE public.newsletter_settings (
  id                  SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  discount_percentage SMALLINT NOT NULL DEFAULT 20 CHECK (discount_percentage BETWEEN 1 AND 100),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.newsletter_settings (id, discount_percentage) VALUES (1, 20)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE public.newsletter_settings IS 'Configuración única (una sola fila, id = 1) del beneficio de primera compra para suscriptores del Newsletter. discount_percentage es la ÚNICA fuente de verdad del %, leída tanto por el popup/checkout (SELECT público) como por create_checkout_order al calcular el monto real a cobrar.';
COMMENT ON COLUMN public.newsletter_settings.discount_percentage IS 'Entero 1-100. Editable únicamente por Admin (ver updateNewsletterDiscountPercentage / updateNewsletterDiscountAction), validado también en servidor además del formulario.';

ALTER TABLE public.newsletter_settings ENABLE ROW LEVEL SECURITY;

-- Lectura pública: el popup "SUSCRÍBETE" (sin sesión) y el checkout
-- (invitado o autenticado) necesitan mostrar el % vigente sin depender de
-- una cuenta. El dato no es sensible (un entero), mismo criterio que
-- "anyone can view campaigns" en 20260810000000_campaigns.sql.
CREATE POLICY "anyone can view newsletter settings"
  ON public.newsletter_settings FOR SELECT
  USING (true);

-- Escritura: reutiliza public.is_admin() (ver
-- 20260706000001_unify_admin_authorization.sql) — el mismo sistema de
-- roles que ya protege el resto de Admin, nunca uno nuevo.
CREATE POLICY "admin manages newsletter settings"
  ON public.newsletter_settings FOR ALL
  USING (public.is_admin());

-- Reutiliza public.set_updated_at(), ya creada para categories/orders.
DROP TRIGGER IF EXISTS set_newsletter_settings_updated_at ON public.newsletter_settings;

CREATE TRIGGER set_newsletter_settings_updated_at
BEFORE UPDATE ON public.newsletter_settings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();


-- ============================================================
-- 2. ORDERS — columnas del descuento Newsletter aplicado + índice
-- ============================================================
-- Separado de `discount` (que sigue siendo exclusivamente el descuento de
-- promociones de producto, sin tocar su significado actual, ver requisito
-- 13 "mostrar por separado"). `newsletter_discount_percentage` congela el
-- % realmente aplicado en el momento de la compra (no una referencia
-- viva a newsletter_settings): si Admin cambia el % después, los pedidos
-- históricos siguen mostrando el % con el que de verdad se cobraron (ver
-- requisito 21).
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS newsletter_discount NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (newsletter_discount >= 0),
  ADD COLUMN IF NOT EXISTS newsletter_discount_percentage SMALLINT;

COMMENT ON COLUMN public.orders.newsletter_discount IS 'Monto del descuento de primera compra Newsletter aplicado a este pedido (0 si no aplicó). Calculado y verificado exclusivamente server-side dentro de create_checkout_order, nunca confiado del cliente.';
COMMENT ON COLUMN public.orders.newsletter_discount_percentage IS 'Snapshot del % de newsletter_settings vigente al momento de esta compra. NULL cuando newsletter_discount = 0 (el pedido nunca tuvo el beneficio).';

-- lower(trim(...)), no solo lower(...): pedidos creados antes de esta
-- migración pueden tener customer_email con espacios sobrantes (nada en el
-- código histórico garantizaba TRIM antes de guardar). Sin el trim acá, un
-- correo así podría no matchear el correo (ya sí trimeado, ver v_email_lower
-- más abajo) que un comprador recurrente escribe hoy en el checkout,
-- dejándolo pasar como "primera compra" cuando en realidad no lo es (ver
-- punto F de la revisión: falso negativo de "ya compró"). El índice de la
-- sección 4 usa EXACTAMENTE la misma expresión, a propósito.
CREATE INDEX IF NOT EXISTS idx_orders_customer_email_lower ON public.orders (lower(trim(customer_email)));


-- ============================================================
-- 3. PAYMENT -> ORDERS.paid_at — trigger que por fin puebla la columna
-- ============================================================
-- orders.paid_at existe desde 20260802000000 ("momento en que se
-- confirmó el pago") pero ningún código lo escribía todavía (no hay
-- integración de pasarela real): queda NULL hasta que algo ponga
-- payment.status = 'approved' (hoy: un cambio manual de Admin en
-- Supabase; a futuro: el webhook de Wompi). Este trigger es lo que
-- convierte ese evento en el paid_at real del pedido — la fuente de
-- verdad de "esta persona ya realizó su primera compra" (ver
-- create_checkout_order más abajo) y la columna que protege el índice
-- único de la sección 4 contra la condición de carrera del requisito 29.
--
-- paid_at se fija UNA SOLA VEZ (COALESCE) y NUNCA se limpia, ni siquiera
-- si el pago se reembolsa después (payment.status pasa a 'refunded'):
-- decisión explícita — un reembolso no le devuelve a nadie su elegibilidad
-- de "primera compra", porque de lo contrario pagar con el descuento y
-- pedir reembolso sería una forma trivial de reutilizar el beneficio
-- indefinidamente (ver requisito 17, "evitar fraude / reutilización").
-- pending/rejected nunca llegan a poner paid_at (nunca pasan por
-- status = 'approved'). cancelled es un estado de ORDERS, no de payment,
-- e independiente de esto: si un pedido ya pagado se cancela después,
-- paid_at sigue reflejando el hecho histórico real de que sí se pagó.
CREATE OR REPLACE FUNCTION public.sync_orders_paid_at_from_payment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_constraint_name TEXT;
BEGIN
  IF NEW.status = 'approved' AND (OLD.status IS DISTINCT FROM 'approved') THEN
    BEGIN
      UPDATE public.orders
      SET paid_at = COALESCE(paid_at, NOW())
      WHERE id = NEW.order_id;
    EXCEPTION WHEN unique_violation THEN
      -- No todo unique_violation en este UPDATE es necesariamente
      -- orders_one_newsletter_discount_per_paid_email (sección 4) — hoy es
      -- el único índice único que involucra paid_at, pero si en el futuro
      -- se agrega otro, este bloque NO debe convertir silenciosamente ese
      -- otro error en un mensaje que hable del Newsletter. Se identifica
      -- el constraint/índice real que disparó la excepción y solo se
      -- reemplaza el mensaje cuando es efectivamente ese; cualquier otro
      -- se re-lanza intacto (RAISE sin argumentos re-lanza la excepción
      -- capturada tal cual).
      GET STACKED DIAGNOSTICS v_constraint_name = CONSTRAINT_NAME;

      IF v_constraint_name = 'orders_one_newsletter_discount_per_paid_email' THEN
        RAISE EXCEPTION 'No se puede confirmar el pago: este correo ya tiene otra compra pagada con el descuento del Newsletter aplicado.';
      END IF;

      RAISE;
    END;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS payment_sync_orders_paid_at ON public.payment;

CREATE TRIGGER payment_sync_orders_paid_at
AFTER UPDATE OF status ON public.payment
FOR EACH ROW
EXECUTE FUNCTION public.sync_orders_paid_at_from_payment();


-- ============================================================
-- 4. ÍNDICE ÚNICO — guarda de condición de carrera (requisito 29)
-- ============================================================
-- A lo sumo UNA fila por correo puede estar, a la vez, marcada con
-- newsletter_discount > 0 Y paid_at IS NOT NULL. Dos checkouts
-- concurrentes del mismo correo pueden ambos crear un pedido 'pending'
-- con el descuento aplicado (ninguno bloquea al otro: ninguno está pagado
-- todavía, paid_at IS NULL en ambos — el predicado del índice no aplica
-- todavía a ninguna de las dos filas). El punto de choque real es más
-- tarde: si alguien intenta aprobar el pago de AMBOS pedidos, la primera
-- UPDATE ... SET paid_at que se ejecute inserta la entrada
-- lower(trim(customer_email)) en este índice; la SEGUNDA UPDATE (mismo
-- correo, también newsletter_discount > 0) intenta insertar la MISMA
-- clave. Postgres garantiza la unicidad de un índice a nivel del propio
-- motor de índices (no de la lógica de la aplicación): si ambas
-- transacciones corren de verdad en paralelo, la segunda queda bloqueada
-- esperando a que la primera termine, y al reanudar detecta el conflicto y
-- falla con unique_violation — nunca las dos pueden terminar comprometidas
-- (committed) con la misma clave. Por eso el trigger de la sección 3 no
-- necesita ningún candado manual (advisory lock, SELECT ... FOR UPDATE,
-- etc.): la propia restricción única de Postgres YA es esa garantía.
CREATE UNIQUE INDEX orders_one_newsletter_discount_per_paid_email
  ON public.orders (lower(trim(customer_email)))
  WHERE newsletter_discount > 0 AND paid_at IS NOT NULL;

COMMENT ON INDEX public.orders_one_newsletter_discount_per_paid_email IS 'A lo sumo un pedido PAGADO por correo puede tener el descuento Newsletter aplicado — evita que el beneficio se consuma dos veces por una condición de carrera entre dos checkouts simultáneos (ver trigger sync_orders_paid_at_from_payment). lower(trim(...)) para coincidir exactamente con la normalización usada en create_checkout_order y en idx_orders_customer_email_lower.';


-- ============================================================
-- 5. CREATE_CHECKOUT_ORDER — reconstruye el precio real del pedido
-- ============================================================
-- Misma firma de 19 parámetros que la versión vigente
-- (20260816000000_fix_checkout_order_reference_ambiguity.sql): ningún
-- cambio de contrato para el cliente que la invoca desde el checkout
-- (checkout_order_payload.ts / checkout_order_repository.ts / types/
-- database.ts no se tocan). p_subtotal/p_discount/p_total se siguen
-- recibiendo pero quedan completamente ignorados para el cálculo (ver
-- cabecera de esta migración) — el dinero real sale exclusivamente de
-- recalcular cada item contra `tshirt`/`tshirt_variants`/
-- `promotion_products`/`promotions`/`newsletter_settings` EN ESTE
-- MOMENTO, dentro de la transacción.
CREATE OR REPLACE FUNCTION public.create_checkout_order(
  p_recipient_name             TEXT,
  p_recipient_document_type    TEXT,
  p_recipient_document_number  TEXT,
  p_shipping_department        TEXT,
  p_shipping_city              TEXT,
  p_shipping_address           TEXT,
  p_shipping_neighborhood      TEXT,
  p_shipping_complement        TEXT,
  p_shipping_notes             TEXT,
  p_shipping_phone             TEXT,
  p_customer_name              TEXT,
  p_customer_email             TEXT,
  p_customer_document          TEXT,
  p_customer_phone             TEXT,
  p_subtotal                   NUMERIC, -- IGNORADO para el cálculo, ver cabecera
  p_discount                   NUMERIC, -- IGNORADO para el cálculo, ver cabecera
  p_total                      NUMERIC, -- IGNORADO para el cálculo, ver cabecera
  p_payment_provider           TEXT,
  p_items                      JSONB
)
RETURNS TABLE (id UUID, reference TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id                 UUID := auth.uid(); -- NULL para invitados; jamás un parámetro recibido del cliente
  v_customer_email              TEXT := NULLIF(TRIM(p_customer_email), '');
  v_email_lower                 TEXT;
  v_order_id                    UUID;
  v_reference                   TEXT;
  v_item                        JSONB;
  v_priced_items                JSONB := '[]'::jsonb;
  v_item_product_id             UUID;
  v_item_variant_id             UUID;
  v_item_quantity                INT;
  v_item_base_price              NUMERIC;
  v_item_reference                TEXT;
  v_item_color                    TEXT;
  v_item_size                     TEXT;
  v_item_discounted_price          NUMERIC; -- NULL si ninguna promoción de precio le aplica ahora
  v_item_final_price               NUMERIC;
  v_newsletter_confirmed           BOOLEAN;
  v_already_purchased              BOOLEAN;
  v_newsletter_pct                 SMALLINT;
  v_newsletter_eligible            BOOLEAN;
  v_subtotal_total                 NUMERIC := 0; -- SUM(tshirt.price * qty) real
  v_promo_discount_total           NUMERIC := 0; -- SUM((base - final) * qty) real
  v_newsletter_discount_total      NUMERIC := 0;
  v_newsletter_applied_pct         SMALLINT;
  v_shipping_cost                  NUMERIC := 0; -- sin lógica de envío todavía, igual que hoy
  v_final_total                    NUMERIC;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  IF v_customer_email IS NULL THEN
    RAISE EXCEPTION 'El correo del comprador es requerido';
  END IF;

  v_email_lower := lower(v_customer_email);

  -- ---- Elegibilidad Newsletter (requisitos 1-4, 16-21) ----
  SELECT EXISTS (
    SELECT 1 FROM public.newsletter_subscribers
    WHERE lower(email) = v_email_lower AND status = 'confirmed'
  ) INTO v_newsletter_confirmed;

  -- "Ya compró antes" = existe algún pedido de ese correo con paid_at
  -- poblado (ver sección 3: se fija una sola vez cuando payment.status
  -- pasa a 'approved' y NUNCA se limpia, ni con un reembolso posterior —
  -- decisión explícita, ver comentario del trigger). lower(trim(...)) en
  -- AMBOS lados para que datos históricos con espacios sobrantes no
  -- produzcan un falso negativo (ver punto F de la revisión).
  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE lower(trim(o.customer_email)) = v_email_lower AND o.paid_at IS NOT NULL
  ) INTO v_already_purchased;

  -- `newsletter_settings.id` calificado a propósito: RETURNS TABLE (id UUID,
  -- reference TEXT) crea variables OUT implícitas llamadas `id`/`reference`
  -- visibles en toda la función (ver
  -- 20260816000000_fix_checkout_order_reference_ambiguity.sql, que ya
  -- documentó y corrigió el mismo problema) — sin calificar, `WHERE id = 1`
  -- sería ambiguo entre esa variable OUT y la columna.
  SELECT discount_percentage INTO v_newsletter_pct FROM public.newsletter_settings WHERE newsletter_settings.id = 1;

  v_newsletter_eligible := v_newsletter_confirmed AND NOT v_already_purchased;

  -- ---- Reconstrucción del precio real, item por item ----
  -- Único lugar donde se decide cuánto vale cada línea del pedido. Todo lo
  -- que el cliente manda en p_items (product_id/variant_id/quantity) se
  -- usa solo para IDENTIFICAR qué está comprando, nunca para decidir
  -- cuánto cuesta: precio, si tiene promoción vigente, y color/talla
  -- reales de la variante salen siempre de una consulta a la base de
  -- datos hecha AQUÍ, dentro de esta misma transacción.
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := (v_item->>'product_id')::UUID;
    v_item_variant_id := (v_item->>'variant_id')::UUID;
    v_item_quantity := (v_item->>'quantity')::INT;

    IF v_item_product_id IS NULL OR v_item_variant_id IS NULL THEN
      RAISE EXCEPTION 'Uno de los productos del carrito es inválido';
    END IF;

    IF v_item_quantity IS NULL OR v_item_quantity <= 0 THEN
      RAISE EXCEPTION 'La cantidad de uno de los productos del carrito no es válida';
    END IF;

    -- Precio base REAL (tshirt.price es la única fuente de precio en todo
    -- el esquema: tshirt_variants NO tiene columna price — confirmado,
    -- ver types/database.ts TshirtVariant — así que no existe un precio
    -- distinto por variante que reconciliar). tshirt.reference se trae en
    -- la misma consulta para no repetirla más abajo.
    SELECT tshirt.price, tshirt.reference INTO v_item_base_price, v_item_reference
    FROM public.tshirt
    WHERE tshirt.id = v_item_product_id;

    IF v_item_base_price IS NULL THEN
      RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
    END IF;

    -- Variante real: debe existir Y pertenecer a este product_id (una FK
    -- simple sobre variant_id no alcanzaría a detectar un variant_id de
    -- OTRO producto enviado junto a este product_id). color/size salen de
    -- acá, nunca del payload del cliente.
    SELECT variant.color, variant.size INTO v_item_color, v_item_size
    FROM public.tshirt_variants variant
    WHERE variant.id = v_item_variant_id AND variant.tshirt_id = v_item_product_id;

    IF v_item_color IS NULL THEN
      RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
    END IF;

    -- Mejor precio con promoción vigente AHORA MISMO (directa, o heredada
    -- de categoría/etiqueta/género) — MISMA regla que computeDiscountedPrice
    -- en lib/pricing/promotion_pricing.ts: entre las promociones que
    -- reducen precio (percentage/fixed_amount; free_shipping excluida a
    -- propósito, igual que en TypeScript, porque no reduce precio), se
    -- toma la que resulte en el precio más bajo (MIN sobre el precio ya
    -- aplicado de cada una — no "la primera que matchee"). Ventana
    -- starts_at/ends_at con los mismos operadores que isPromotionInEffect
    -- (NULL = sin límite; <= / >= en los bordes, no < / >). NULL (MIN
    -- sobre cero filas) significa "sin promoción vigente ahora" — se usa
    -- también como la señal de "no acumular" para el Newsletter más abajo.
    SELECT MIN(
      CASE pr.discount_type
        WHEN 'percentage'   THEN GREATEST(v_item_base_price - (v_item_base_price * pr.discount_value / 100.0), 0)
        WHEN 'fixed_amount' THEN GREATEST(v_item_base_price - pr.discount_value, 0)
      END
    ) INTO v_item_discounted_price
    FROM public.promotion_products pp
    JOIN public.promotions pr ON pr.id = pp.promotion_id
    WHERE pr.active
      AND pr.discount_type IN ('percentage', 'fixed_amount')
      AND (pr.starts_at IS NULL OR pr.starts_at <= NOW())
      AND (pr.ends_at IS NULL OR pr.ends_at >= NOW())
      AND (
        pp.tshirt_id = v_item_product_id
        OR pp.category_id IN (SELECT category_id FROM public.tshirt_categories WHERE tshirt_id = v_item_product_id)
        OR pp.tag_id IN (SELECT tag_id FROM public.tshirt_tags WHERE tshirt_id = v_item_product_id)
        OR pp.gender_id IN (SELECT gender_id FROM public.tshirt_genders WHERE tshirt_id = v_item_product_id)
      );

    v_item_final_price := COALESCE(v_item_discounted_price, v_item_base_price);

    v_subtotal_total := v_subtotal_total + (v_item_base_price * v_item_quantity);
    v_promo_discount_total := v_promo_discount_total + ((v_item_base_price - v_item_final_price) * v_item_quantity);

    -- Newsletter: solo sobre items SIN promoción de producto vigente ahora
    -- (v_item_discounted_price IS NULL), y siempre sobre v_item_base_price
    -- (el precio real), nunca sobre nada que haya mandado el cliente.
    IF v_newsletter_eligible AND v_newsletter_pct IS NOT NULL AND v_item_discounted_price IS NULL THEN
      v_newsletter_discount_total := v_newsletter_discount_total
        + ROUND(v_item_base_price * v_item_quantity * v_newsletter_pct / 100.0, 2);
    END IF;

    -- Se acumula ya con el precio final REAL resuelto, para insertar
    -- order_items en un segundo recorrido sin volver a consultar nada
    -- (evita cualquier posibilidad de que las dos pasadas calculen
    -- resultados distintos). product_name/image_url siguen siendo
    -- snapshot confiado del cliente (cosméticos, no afectan el dinero) —
    -- igual que antes de esta migración.
    v_priced_items := v_priced_items || jsonb_build_array(jsonb_build_object(
      'variant_id', v_item_variant_id,
      'product_id', v_item_product_id,
      'quantity', v_item_quantity,
      'unit_price', v_item_final_price,
      'product_name', v_item->>'product_name',
      'color', v_item_color,
      'size', v_item_size,
      'image_url', v_item->>'image_url',
      'product_reference', v_item_reference
    ));
  END LOOP;

  v_newsletter_applied_pct := CASE WHEN v_newsletter_discount_total > 0 THEN v_newsletter_pct END;

  -- Total real = subtotal real - descuento de promociones real - descuento
  -- Newsletter real + envío (0, ver cabecera). Nunca p_total.
  v_final_total := GREATEST(v_subtotal_total - v_promo_discount_total - v_newsletter_discount_total, 0) + v_shipping_cost;

  INSERT INTO public.orders (
    profile_id, recipient_name, recipient_document_type, recipient_document_number,
    shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
    customer_name, customer_email, customer_document, customer_phone,
    subtotal, discount, newsletter_discount, newsletter_discount_percentage, shipping_cost, total, status
  ) VALUES (
    v_profile_id, p_recipient_name, NULLIF(p_recipient_document_type, ''), NULLIF(p_recipient_document_number, ''),
    p_shipping_department, p_shipping_city, p_shipping_address, p_shipping_neighborhood, NULLIF(p_shipping_complement, ''), NULLIF(p_shipping_notes, ''), p_shipping_phone,
    p_customer_name, v_customer_email, p_customer_document, p_customer_phone,
    v_subtotal_total, v_promo_discount_total, v_newsletter_discount_total, v_newsletter_applied_pct, v_shipping_cost, v_final_total, 'pending'
  )
  RETURNING orders.id, orders.reference INTO v_order_id, v_reference;

  FOR v_item IN SELECT * FROM jsonb_array_elements(v_priced_items)
  LOOP
    INSERT INTO public.order_items (
      order_id, variant_id, product_id, quantity, unit_price, product_name, color, size, image_url,
      product_reference
    ) VALUES (
      v_order_id,
      (v_item->>'variant_id')::UUID,
      (v_item->>'product_id')::UUID,
      (v_item->>'quantity')::INT,
      (v_item->>'unit_price')::NUMERIC,
      v_item->>'product_name',
      v_item->>'color',
      v_item->>'size',
      v_item->>'image_url',
      v_item->>'product_reference'
    );
  END LOOP;

  -- amount = v_final_total (reconstruido y verificado), NUNCA p_total.
  INSERT INTO public.payment (order_id, status, amount, provider)
  VALUES (v_order_id, 'pending', v_final_total, p_payment_provider);

  RETURN QUERY SELECT v_order_id, v_reference;
END;
$$;

REVOKE ALL ON FUNCTION public.create_checkout_order FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_checkout_order TO authenticated, anon;

COMMIT;
