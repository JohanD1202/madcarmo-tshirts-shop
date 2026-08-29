-- ============================================================
-- Migration: Lógica de envíos — tarifa estándar + Tuluá gratis
-- ============================================================
-- Contexto:
--   Hasta ahora prepare_wompi_payment fijaba `v_shipping_cost := 0` siempre
--   (no existía ninguna lógica real de costo de envío en el proyecto — ver
--   20260821000000). El checkout mostraba "Envío gratis" al alcanzar
--   $250.000 (FREE_SHIPPING_THRESHOLD, cliente) pero nunca cobraba envío.
--
--   Regla comercial nueva (misma que resolveShipping en lib/shipping/
--   shipping_engine.ts — este archivo es su espejo AUTORITATIVO):
--     1. Algún item con promoción de envío gratis vigente  -> GRATIS
--     2. Subtotal (neto de promociones de producto) >= umbral -> GRATIS
--     3. Ciudad de envío en `shipping_free_cities` (ej. Tuluá) -> GRATIS
--     4. En cualquier otro caso                             -> tarifa estándar
--   La regla del umbral de $250.000 NO cambia (mismo comportamiento, mismo
--   valor): solo se le AÑADE la excepción por ciudad y se le da efecto real
--   al cobro.
--
--   Configuración desacoplada (nada hardcodeado en la función):
--     * `shipping_settings` (singleton id=1): tarifa estándar + umbral.
--     * `shipping_free_cities`: ciudades/zonas con envío gratis siempre.
--     * `public.normalize_city_name(text)`: match robusto de ciudad
--       (minúsculas, sin tildes) — espejo de normalizeCityName en TS.
--   Para migrar a tarifa por ciudad / API de transportadora en el futuro se
--   cambia la fuente de datos que lee esta función, sin tocar el checkout,
--   el carrito, la creación de órdenes ni el flujo de pago.
--
--   La orden guarda `shipping_cost` y `total` desde el snapshot de
--   checkout_payload (finalize_wompi_payment_attempt, sin cambios): un
--   pedido histórico conserva el envío que se le cobró, nunca se recalcula.
--
--   Sobre prepare_wompi_payment: se reproduce el cuerpo de
--   20261005000000_prepare_wompi_payment_combo_promotions.sql byte a byte,
--   con estos cambios acotados:
--     * DECLARE: variables de envío (acumuladores de ids por tipo, flags,
--       tarifa/umbral leídos de shipping_settings).
--     * En el LOOP de items: acumular product_id por tipo (para el chequeo
--       de promoción de envío gratis).
--     * Tras el LOOP y antes de `v_final_total`: resolver `v_shipping_cost`
--       con la regla de 4 pasos.
--   `v_final_total` ya sumaba `+ v_shipping_cost`; el payload ya guardaba
--   `shipping_cost`/`total`. La firma de 16 parámetros NO cambia.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. Configuración de envíos (desacoplada de la función)
-- ============================================================

-- Singleton (patrón `id SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1)`, ver
-- newsletter_settings): lectura sin ambigüedad `WHERE id = 1`. Estos valores
-- deben coincidir con lib/shipping/shipping_config.ts (vista previa del
-- checkout) — el servidor los vuelve a resolver desde cero al cobrar.
CREATE TABLE IF NOT EXISTS public.shipping_settings (
  id                       SMALLINT PRIMARY KEY DEFAULT 1 CHECK (id = 1),
  standard_cost            NUMERIC(10,2) NOT NULL DEFAULT 20000 CHECK (standard_cost >= 0),
  free_shipping_threshold  NUMERIC(10,2) NOT NULL DEFAULT 250000 CHECK (free_shipping_threshold >= 0),
  updated_at               TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO public.shipping_settings (id, standard_cost, free_shipping_threshold)
VALUES (1, 20000, 250000)
ON CONFLICT (id) DO NOTHING;

COMMENT ON TABLE public.shipping_settings IS 'Configuración única (id = 1) de la tarifa de envío: standard_cost (envío estándar) y free_shipping_threshold (umbral de pedido para envío gratis). Leída por prepare_wompi_payment de forma autoritativa. Editable solo por Admin.';

ALTER TABLE public.shipping_settings ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view shipping settings"
  ON public.shipping_settings FOR SELECT
  USING (true);

CREATE POLICY "admin manages shipping settings"
  ON public.shipping_settings FOR ALL
  USING (public.is_admin());

DROP TRIGGER IF EXISTS set_shipping_settings_updated_at ON public.shipping_settings;
CREATE TRIGGER set_shipping_settings_updated_at
BEFORE UPDATE ON public.shipping_settings
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- Ciudades / zonas con envío gratis SIEMPRE (sin importar el valor del
-- pedido). `city_normalized` = nombre del municipio ya normalizado (ver
-- normalize_city_name): el match nunca depende de mayúsculas/tildes.
-- `city_label` / `department` son para lectura/administración.
CREATE TABLE IF NOT EXISTS public.shipping_free_cities (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  city_label       TEXT NOT NULL,
  department       TEXT NOT NULL,
  city_normalized  TEXT NOT NULL UNIQUE,
  active           BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE public.shipping_free_cities IS 'Ciudades/zonas con envío gratis permanente (independiente del valor del pedido). Leída por prepare_wompi_payment. Editable solo por Admin.';

ALTER TABLE public.shipping_free_cities ENABLE ROW LEVEL SECURITY;

CREATE POLICY "anyone can view shipping free cities"
  ON public.shipping_free_cities FOR SELECT
  USING (true);

CREATE POLICY "admin manages shipping free cities"
  ON public.shipping_free_cities FOR ALL
  USING (public.is_admin());

-- Espejo EXACTO de normalizeCityName en lib/shipping/shipping_city.ts:
-- minúsculas + sin diacríticos + trim. translate() cubre los diacríticos
-- del español sin depender de la extensión `unaccent`. IMMUTABLE: se puede
-- usar en índices/comparaciones sin recalcular.
CREATE OR REPLACE FUNCTION public.normalize_city_name(p_city TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT btrim(lower(translate(
    COALESCE(p_city, ''),
    'ÁÀÄÂÃáàäâãÉÈËÊéèëêÍÌÏÎíìïîÓÒÖÔÕóòöôõÚÙÜÛúùüûÑñ',
    'AAAAAaaaaaEEEEeeeeIIIIiiiiOOOOOoooooUUUUuuuuNn'
  )))
$$;

COMMENT ON FUNCTION public.normalize_city_name IS 'Normaliza un nombre de municipio (minúsculas, sin tildes, trim) para comparación robusta. Espejo de normalizeCityName en lib/shipping/shipping_city.ts.';

INSERT INTO public.shipping_free_cities (city_label, department, city_normalized, active)
VALUES ('Tuluá', 'Valle del Cauca', public.normalize_city_name('Tuluá'), TRUE)
ON CONFLICT (city_normalized) DO NOTHING;


-- ============================================================
-- 2. prepare_wompi_payment — cálculo real del costo de envío
-- ============================================================

-- Defensivo: si por cualquier motivo quedó en el catálogo la firma vieja de
-- 15 parámetros (sin p_discount_code), se elimina para que no haya
-- ambigüedad de overload para PostgREST. Idempotente.
DROP FUNCTION IF EXISTS public.prepare_wompi_payment(
  TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, TEXT, JSONB
);

CREATE OR REPLACE FUNCTION public.prepare_wompi_payment(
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
  p_items                      JSONB,
  p_discount_code              TEXT DEFAULT NULL
)
RETURNS TABLE (attempt_id UUID, reference TEXT, amount_in_cents BIGINT, currency CHAR(3))
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_profile_id                 UUID := auth.uid(); -- NULL para invitados; jamás un parámetro recibido del cliente
  v_customer_email              TEXT := NULLIF(TRIM(p_customer_email), '');
  v_email_lower                 TEXT;
  v_reference                   TEXT;
  v_attempt_id                  UUID;
  v_item                        JSONB;
  v_priced_items                JSONB := '[]'::jsonb;
  v_item_product_id             UUID;
  v_item_product_type            TEXT;
  v_item_variant_id             UUID;
  v_item_quantity                INT;
  v_item_base_price              NUMERIC;
  v_item_reference                TEXT;
  v_item_color                    TEXT;
  v_item_size                     TEXT;
  v_item_size_input                TEXT;
  v_item_discounted_price          NUMERIC; -- NULL si ninguna promoción de precio le aplica ahora
  v_item_final_price               NUMERIC;
  v_combo_has_sizes                BOOLEAN;
  v_subtotal_total                 NUMERIC := 0; -- SUM(precio_base * qty) real
  v_promo_discount_total           NUMERIC := 0; -- SUM((base - final) * qty) real
  v_newsletter_discount_total      NUMERIC := 0; -- SIEMPRE 0 para pedidos nuevos (ver cabecera): auto-descuento eliminado
  v_newsletter_applied_pct         SMALLINT;      -- SIEMPRE NULL para pedidos nuevos
  v_shipping_cost                  NUMERIC := 0; -- resuelto tras el LOOP (ver sección de envío)
  v_final_total                    NUMERIC;
  v_checkout_payload               JSONB;
  -- ---- Cálculo del costo de envío ----
  -- product_id acumulado por tipo dentro del LOOP: se usa después para saber
  -- si alguna promoción de envío gratis vigente cubre algún item del carrito.
  v_ship_tshirt_ids                UUID[] := '{}';
  v_ship_cap_ids                   UUID[] := '{}';
  v_ship_combo_ids                 UUID[] := '{}';
  v_ship_has_free_shipping_promo   BOOLEAN := FALSE;
  v_ship_standard_cost             NUMERIC;
  v_ship_free_threshold            NUMERIC;
  v_ship_subtotal_after_promo      NUMERIC;
  -- ---- Reservas de stock (camisetas, gorras y ahora componentes de Combo) ----
  v_reservation_items              JSONB := '[]'::jsonb;
  v_reservation_id                 UUID;
  v_reservation_minutes            INT;
  -- ---- Resolución de componentes de un Combo ----
  v_combo_tshirt_component         RECORD;
  v_combo_cap_component            RECORD;
  v_combo_variant_id                UUID;
  -- ---- Cupón de descuento (NUEVO) ----
  v_discount_code_input             TEXT := NULLIF(TRIM(p_discount_code), '');
  v_discount_valid                  BOOLEAN;
  v_discount_reason                 TEXT;
  v_discount_code_id                UUID;
  v_discount_code_type              TEXT;
  v_discount_code_value             NUMERIC;
  v_discount_code_amount            NUMERIC := 0;
  v_discount_code_percentage        SMALLINT;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  IF v_customer_email IS NULL THEN
    RAISE EXCEPTION 'El correo del comprador es requerido';
  END IF;

  v_email_lower := lower(v_customer_email);

  -- ---- Cupón de descuento: verificación AUTORITATIVA (NUEVO) ----
  -- Mismo motor que la preview pública (validate_discount_code, ver
  -- 20260918000000_discount_codes.sql) — nunca se confía en el % que haya
  -- mostrado el checkout, se vuelve a evaluar acá desde cero. Un código
  -- inválido/ya redimido aborta TODA la función: nunca se llega a
  -- reservar stock ni a crear el payment_attempt con un cupón que no es
  -- válido.
  IF v_discount_code_input IS NOT NULL THEN
    SELECT e.is_valid, e.reason, e.discount_code_id, e.code, e.discount_type, e.discount_value
      INTO v_discount_valid, v_discount_reason, v_discount_code_id, v_discount_code_input, v_discount_code_type, v_discount_code_value
    FROM public.evaluate_discount_code(v_discount_code_input, v_customer_email) e;

    IF NOT v_discount_valid THEN
      IF v_discount_reason = 'already_redeemed' THEN
        RAISE EXCEPTION 'Este código ya fue redimido.';
      ELSE
        RAISE EXCEPTION 'Código de descuento no válido.';
      END IF;
    END IF;
  END IF;

  -- ---- Reconstrucción del precio real, item por item ----
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_item_product_id := (v_item->>'product_id')::UUID;
    v_item_product_type := COALESCE(v_item->>'product_type', 'tshirt');
    v_item_variant_id := (v_item->>'variant_id')::UUID;
    v_item_quantity := (v_item->>'quantity')::INT;

    IF v_item_product_id IS NULL OR v_item_variant_id IS NULL THEN
      RAISE EXCEPTION 'Uno de los productos del carrito es inválido';
    END IF;

    IF v_item_quantity IS NULL OR v_item_quantity <= 0 THEN
      RAISE EXCEPTION 'La cantidad de uno de los productos del carrito no es válida';
    END IF;

    -- Acumula el product_id por tipo — usado tras el LOOP para el chequeo de
    -- promoción de envío gratis. No influye en precio, stock ni promociones.
    IF v_item_product_type = 'cap' THEN
      v_ship_cap_ids := v_ship_cap_ids || v_item_product_id;
    ELSIF v_item_product_type = 'combo' THEN
      v_ship_combo_ids := v_ship_combo_ids || v_item_product_id;
    ELSE
      v_ship_tshirt_ids := v_ship_tshirt_ids || v_item_product_id;
    END IF;

    IF v_item_product_type = 'combo' THEN
      SELECT combo.price, combo.reference INTO v_item_base_price, v_item_reference
      FROM public.combo
      WHERE combo.id = v_item_product_id;

      IF v_item_base_price IS NULL THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      -- Un Combo no tiene color (ver comentario de cabecera).
      v_item_color := NULL;

      v_item_size_input := v_item->>'size';

      SELECT EXISTS (
        SELECT 1 FROM public.combo_sizes cs WHERE cs.combo_id = v_item_product_id
      ) INTO v_combo_has_sizes;

      IF v_combo_has_sizes THEN
        -- El combo incluye camisetas: la talla enviada debe ser una de las
        -- configuradas para este combo (combo_sizes), igual criterio que
        -- "la variante debe existir y pertenecer al producto" en tshirt/cap.
        SELECT cs.size INTO v_item_size
        FROM public.combo_sizes cs
        WHERE cs.combo_id = v_item_product_id AND cs.size = v_item_size_input;

        IF v_item_size IS NULL THEN
          RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
        END IF;
      ELSE
        -- Combo sin camisetas (solo gorras): no hay talla que elegir, mismo
        -- sentinel 'U' que ya usa Gorras (CapSize) para "nada que elegir".
        v_item_size := COALESCE(NULLIF(v_item_size_input, ''), 'U');
      END IF;

      -- CAMBIO Combos: descuento de promoción vigente para este Combo —
      -- ÚNICAMENTE targets combo_id directos (Combos NO hereda por
      -- colección/etiqueta/género y NO tiene bandera "aplicar a todos": así
      -- lo define el modelo de datos, ver 20260830010000_combo_promotion_targets.sql).
      -- Misma elección MIN(...) y mismo criterio "vigente ahora" que las ramas
      -- camiseta/gorra. NULL explícito si ninguna aplica (no arrastra el valor
      -- de una iteración previa del LOOP).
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
        AND pp.combo_id = v_item_product_id;

      -- ---- Reserva atómica de TODOS los componentes reales del Combo,
      -- usando exactamente las mismas funciones atómicas que ya usan las
      -- ramas 'tshirt'/'cap' — ningún mecanismo nuevo. ----
      FOR v_combo_tshirt_component IN
        SELECT cti.tshirt_id, cti.color, cti.quantity, t.name AS product_name
        FROM public.combo_tshirt_items cti
        JOIN public.tshirt t ON t.id = cti.tshirt_id
        WHERE cti.combo_id = v_item_product_id
      LOOP
        IF v_combo_tshirt_component.color IS NULL THEN
          -- Combo sin color fijado para esta camiseta (pendiente de
          -- configurar en Admin): nunca vendible.
          RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
        END IF;

        SELECT tv.id INTO v_combo_variant_id
        FROM public.tshirt_variants tv
        WHERE tv.tshirt_id = v_combo_tshirt_component.tshirt_id
          AND tv.color = v_combo_tshirt_component.color
          AND tv.size = v_item_size;

        IF v_combo_variant_id IS NULL THEN
          RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
        END IF;

        IF NOT public.reserve_tshirt_variant_stock(v_combo_variant_id, v_combo_tshirt_component.quantity * v_item_quantity) THEN
          RAISE EXCEPTION 'No hay suficiente stock disponible para "%" (componente de "%")',
            v_combo_tshirt_component.product_name, v_item->>'product_name';
        END IF;

        v_reservation_items := v_reservation_items || jsonb_build_array(jsonb_build_object(
          'product_type', 'tshirt',
          'variant_id', v_combo_variant_id,
          'quantity', v_combo_tshirt_component.quantity * v_item_quantity,
          'source_combo_id', v_item_product_id
        ));
      END LOOP;

      FOR v_combo_cap_component IN
        SELECT cci.cap_id, cci.quantity, c.name AS product_name
        FROM public.combo_cap_items cci
        JOIN public.cap c ON c.id = cci.cap_id
        WHERE cci.combo_id = v_item_product_id
      LOOP
        SELECT cv.id INTO v_combo_variant_id
        FROM public.cap_variants cv
        WHERE cv.cap_id = v_combo_cap_component.cap_id
        LIMIT 1;

        IF v_combo_variant_id IS NULL THEN
          RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
        END IF;

        IF NOT public.reserve_cap_variant_stock(v_combo_variant_id, v_combo_cap_component.quantity * v_item_quantity) THEN
          RAISE EXCEPTION 'No hay suficiente stock disponible para "%" (componente de "%")',
            v_combo_cap_component.product_name, v_item->>'product_name';
        END IF;

        v_reservation_items := v_reservation_items || jsonb_build_array(jsonb_build_object(
          'product_type', 'cap',
          'variant_id', v_combo_variant_id,
          'quantity', v_combo_cap_component.quantity * v_item_quantity,
          'source_combo_id', v_item_product_id
        ));
      END LOOP;
    ELSIF v_item_product_type = 'cap' THEN
      SELECT cap.price, cap.reference, cap.color INTO v_item_base_price, v_item_reference, v_item_color
      FROM public.cap
      WHERE cap.id = v_item_product_id;

      IF v_item_base_price IS NULL THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      SELECT variant.size INTO v_item_size
      FROM public.cap_variants variant
      WHERE variant.id = v_item_variant_id AND variant.cap_id = v_item_product_id;

      IF v_item_size IS NULL THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

      -- CAMBIO C-3: descuento de promoción vigente para esta gorra —
      -- targets cap_id directos + banderas applies_to_all_caps (SIN
      -- herencia por colección/etiqueta/género: así lo define el modelo de
      -- datos para Gorras, ver 20261003000000). Misma elección MIN(...) y
      -- mismo criterio "vigente ahora" que la rama camiseta. NULL explícito
      -- si ninguna aplica (no arrastra el valor de una iteración previa).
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
          pp.cap_id = v_item_product_id
          OR pr.applies_to_all_caps
        );

      -- ---- Reserva atómica de stock (sin cambios) ----
      IF NOT public.reserve_cap_variant_stock(v_item_variant_id, v_item_quantity) THEN
        RAISE EXCEPTION 'No hay suficiente stock disponible para "%" (% / %)', v_item->>'product_name', v_item_color, v_item_size;
      END IF;

      v_reservation_items := v_reservation_items || jsonb_build_array(jsonb_build_object(
        'product_type', 'cap',
        'variant_id', v_item_variant_id,
        'quantity', v_item_quantity
      ));
    ELSE
      SELECT tshirt.price, tshirt.reference INTO v_item_base_price, v_item_reference
      FROM public.tshirt
      WHERE tshirt.id = v_item_product_id;

      IF v_item_base_price IS NULL THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      SELECT variant.color, variant.size INTO v_item_color, v_item_size
      FROM public.tshirt_variants variant
      WHERE variant.id = v_item_variant_id AND variant.tshirt_id = v_item_product_id;

      IF v_item_color IS NULL THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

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
          OR pr.applies_to_all_tshirts
        );

      -- ---- Reserva atómica de stock (sin cambios de comportamiento) ----
      IF NOT public.reserve_tshirt_variant_stock(v_item_variant_id, v_item_quantity) THEN
        RAISE EXCEPTION 'No hay suficiente stock disponible para "%" (% / %)', v_item->>'product_name', v_item_color, v_item_size;
      END IF;

      v_reservation_items := v_reservation_items || jsonb_build_array(jsonb_build_object(
        'product_type', 'tshirt',
        'variant_id', v_item_variant_id,
        'quantity', v_item_quantity
      ));
    END IF;

    v_item_final_price := COALESCE(v_item_discounted_price, v_item_base_price);

    v_subtotal_total := v_subtotal_total + (v_item_base_price * v_item_quantity);
    v_promo_discount_total := v_promo_discount_total + ((v_item_base_price - v_item_final_price) * v_item_quantity);

    v_priced_items := v_priced_items || jsonb_build_array(jsonb_build_object(
      'variant_id', v_item_variant_id,
      'product_id', v_item_product_id,
      'product_type', v_item_product_type,
      'quantity', v_item_quantity,
      'unit_price', v_item_final_price,
      'product_name', v_item->>'product_name',
      'color', v_item_color,
      'size', v_item_size,
      'image_url', v_item->>'image_url',
      'product_reference', v_item_reference
    ));
  END LOOP;

  -- ---- Costo de envío (regla comercial vigente) ----
  -- Espejo autoritativo de resolveShipping (lib/shipping/shipping_engine.ts).
  -- NO modifica ninguna promoción ni el cálculo de descuentos: solo consulta.
  SELECT standard_cost, free_shipping_threshold
    INTO v_ship_standard_cost, v_ship_free_threshold
  FROM public.shipping_settings
  WHERE id = 1;

  v_ship_standard_cost  := COALESCE(v_ship_standard_cost, 20000);
  v_ship_free_threshold := COALESCE(v_ship_free_threshold, 250000);

  -- Base del umbral: subtotal ya neto de promociones de producto (mismo
  -- criterio que la regla vigente de FREE_SHIPPING_THRESHOLD en el cliente).
  v_ship_subtotal_after_promo := GREATEST(v_subtotal_total - v_promo_discount_total, 0);

  -- ¿Algún producto del carrito está cubierto por una promoción de envío
  -- gratis vigente? Mismo modelo de targeting que el descuento de precio
  -- (directo + herencia colección/etiqueta/género + applies_to_all_* para
  -- camiseta; directo para gorra/combo).
  SELECT EXISTS (
    SELECT 1
    FROM public.promotions pr
    WHERE pr.discount_type = 'free_shipping'
      AND pr.active
      AND (pr.starts_at IS NULL OR pr.starts_at <= NOW())
      AND (pr.ends_at IS NULL OR pr.ends_at >= NOW())
      AND (
        (pr.applies_to_all_tshirts AND cardinality(v_ship_tshirt_ids) > 0)
        OR (pr.applies_to_all_caps AND cardinality(v_ship_cap_ids) > 0)
        OR EXISTS (
          SELECT 1
          FROM public.promotion_products pp
          WHERE pp.promotion_id = pr.id
            AND (
              pp.tshirt_id = ANY(v_ship_tshirt_ids)
              OR pp.cap_id = ANY(v_ship_cap_ids)
              OR pp.combo_id = ANY(v_ship_combo_ids)
              OR pp.category_id IN (SELECT category_id FROM public.tshirt_categories WHERE tshirt_id = ANY(v_ship_tshirt_ids))
              OR pp.tag_id IN (SELECT tag_id FROM public.tshirt_tags WHERE tshirt_id = ANY(v_ship_tshirt_ids))
              OR pp.gender_id IN (SELECT gender_id FROM public.tshirt_genders WHERE tshirt_id = ANY(v_ship_tshirt_ids))
            )
        )
      )
  ) INTO v_ship_has_free_shipping_promo;

  IF v_ship_has_free_shipping_promo
     OR v_ship_subtotal_after_promo >= v_ship_free_threshold
     OR EXISTS (
       SELECT 1
       FROM public.shipping_free_cities c
       WHERE c.active
         AND c.city_normalized = public.normalize_city_name(p_shipping_city)
     )
  THEN
    v_shipping_cost := 0;
  ELSE
    v_shipping_cost := v_ship_standard_cost;
  END IF;

  -- ---- Cupón de descuento: cálculo del monto (NUEVO) ----
  -- Sobre el subtotal YA neto de promociones de producto (nunca se
  -- acumula sobre nada que mande el cliente) — porcentaje/monto/total
  -- final siempre decididos acá, jamás confiados del checkout.
  IF v_discount_code_id IS NOT NULL THEN
    IF v_discount_code_type = 'percentage' THEN
      v_discount_code_amount := ROUND(GREATEST(v_subtotal_total - v_promo_discount_total, 0) * v_discount_code_value / 100.0, 2);
      v_discount_code_percentage := v_discount_code_value::SMALLINT;
    ELSE
      v_discount_code_amount := LEAST(v_discount_code_value, GREATEST(v_subtotal_total - v_promo_discount_total, 0));
      v_discount_code_percentage := NULL;
    END IF;
  END IF;

  v_final_total := GREATEST(v_subtotal_total - v_promo_discount_total - v_newsletter_discount_total - v_discount_code_amount, 0) + v_shipping_cost;

  -- No secuencial a propósito (ver comentario de la tabla): identifica el
  -- intento en la URL pública de retorno. gen_random_uuid(): built-in de
  -- pg_catalog, sin dependencia de extensiones.
  v_reference := 'PAY-' || REPLACE(gen_random_uuid()::text, '-', '');

  v_checkout_payload := jsonb_build_object(
    'recipient_name', p_recipient_name,
    'recipient_document_type', NULLIF(p_recipient_document_type, ''),
    'recipient_document_number', NULLIF(p_recipient_document_number, ''),
    'shipping_department', p_shipping_department,
    'shipping_city', p_shipping_city,
    'shipping_address', p_shipping_address,
    'shipping_neighborhood', p_shipping_neighborhood,
    'shipping_complement', NULLIF(p_shipping_complement, ''),
    'shipping_notes', NULLIF(p_shipping_notes, ''),
    'shipping_phone', p_shipping_phone,
    'customer_name', p_customer_name,
    'customer_email', v_customer_email,
    'customer_document', p_customer_document,
    'customer_phone', p_customer_phone,
    'subtotal', v_subtotal_total,
    'discount', v_promo_discount_total,
    'newsletter_discount', v_newsletter_discount_total,
    'newsletter_discount_percentage', v_newsletter_applied_pct,
    'discount_code_id', v_discount_code_id,
    'discount_code', v_discount_code_input,
    'discount_code_percentage', v_discount_code_percentage,
    'discount_code_amount', v_discount_code_amount,
    'shipping_cost', v_shipping_cost,
    'total', v_final_total,
    'items', v_priced_items
  );

  INSERT INTO public.payment_attempts (reference, profile_id, checkout_payload, amount_in_cents, currency, status)
  VALUES (v_reference, v_profile_id, v_checkout_payload, ROUND(v_final_total * 100)::BIGINT, 'COP', 'pending')
  RETURNING id INTO v_attempt_id;

  -- ---- Crear la reserva (solo si el carrito tenía al menos un item/
  -- componente con reserva aplicada — camiseta, gorra o Combo) ----
  IF jsonb_array_length(v_reservation_items) > 0 THEN
    SELECT reservation_minutes INTO v_reservation_minutes
    FROM public.stock_reservation_settings WHERE id = 1;

    INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
    VALUES (v_attempt_id, 'active', NOW() + (COALESCE(v_reservation_minutes, 15) || ' minutes')::INTERVAL)
    RETURNING id INTO v_reservation_id;

    -- product_type viene del propio item ('tshirt'/'cap', nunca 'combo' —
    -- ver contexto de 20260913020000). source_combo_id viene del item
    -- cuando la línea es un componente de Combo; ausente (-> NULL) para
    -- tshirt/cap comprados directamente.
    INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity, source_combo_id)
    SELECT
      v_reservation_id,
      item->>'product_type',
      (item->>'variant_id')::UUID,
      (item->>'quantity')::INT,
      NULLIF(item->>'source_combo_id', '')::UUID
    FROM jsonb_array_elements(v_reservation_items) AS item;
  END IF;

  RETURN QUERY SELECT v_attempt_id, v_reference, ROUND(v_final_total * 100)::BIGINT, 'COP'::CHAR(3);
END;
$$;

COMMENT ON FUNCTION public.prepare_wompi_payment IS 'Punto de entrada del checkout: recalcula el precio real server-side (tshirt, cap o combo según product_type), verifica de forma autoritativa un cupón de descuento opcional (p_discount_code, ver evaluate_discount_code) y guarda un snapshot ya preciado en payment_attempts. Camisetas, gorras y combos aplican el MIN de sus promociones vigentes (tshirt: tshirt_id + herencia colección/etiqueta/género + applies_to_all_tshirts; cap: cap_id + applies_to_all_caps; combo: combo_id directo únicamente). Ya NO otorga el antiguo auto-descuento de "primera compra Newsletter" (ver 20260918020000). Para items de camiseta y gorra reserva stock atómicamente; para Combo reserva el stock real de todos sus componentes. Calcula el costo de envío server-side (shipping_settings + shipping_free_cities: envío gratis por promoción de envío gratis vigente, por subtotal >= umbral, o por ciudad; si no, tarifa estándar) y lo suma al total. NO crea ningún pedido ni redime ningún cupón — eso solo ocurre en finalize_wompi_payment_attempt cuando Wompi confirma el pago aprobado.';

REVOKE ALL ON FUNCTION public.prepare_wompi_payment FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_wompi_payment TO authenticated, anon;

COMMIT;
