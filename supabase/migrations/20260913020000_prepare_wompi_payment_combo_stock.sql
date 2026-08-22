-- ============================================================
-- Migration: prepare_wompi_payment reserva stock real para Combos
-- ============================================================
-- Contexto (ver informe de auditoría "Inventario dinámico de Combos"):
--   Hasta ahora ("Combos no participan de stock en esta fase", ver
--   20260909020000_checkout_cap_stock_integration.sql) un Combo se podía
--   comprar un número ilimitado de veces sin importar el stock real de sus
--   camisetas/gorras — el checkout nunca reservaba nada para una línea
--   product_type='combo'. Esta migración cierra ese hueco: al comprar un
--   Combo, se reserva atómicamente el stock real de CADA uno de sus
--   componentes (camisetas, resueltas por combo_tshirt_items.color fijo +
--   la talla elegida del Combo — ver 20260913000000_combo_tshirt_items_color.sql
--   — y gorras vía combo_cap_items), multiplicado por
--   (cantidad_requerida_del_componente × cantidad_de_combos_comprados).
--
--   Reutiliza EXACTAMENTE la misma infraestructura ya probada para
--   camisetas/gorras sueltas — ningún mecanismo nuevo:
--     - reserve_tshirt_variant_stock / reserve_cap_variant_stock: mismos
--       UPDATE...WHERE atómicos de siempre, ahora también invocados desde
--       la rama 'combo', una vez por cada componente del Combo.
--     - v_reservation_items / stock_reservations / stock_reservation_items:
--       las líneas de componentes de un Combo se acumulan en el MISMO
--       arreglo que ya usan tshirt/cap sueltos y terminan en las MISMAS
--       filas de stock_reservation_items (product_type='tshirt'|'cap',
--       nunca 'combo' — el Combo en sí no es lo que se reserva, sus
--       componentes reales sí). Esto es intencional y es la pieza clave de
--       todo el diseño: significa que finalize_wompi_payment_attempt,
--       transition_stock_reservation y release_expired_stock_reservations
--       NO NECESITAN NINGÚN CAMBIO — ya saben consumir/liberar/expirar
--       cualquier fila de stock_reservation_items sin que les importe si
--       esa fila vino de una línea de carrito tshirt/cap directa o de un
--       componente de Combo. Un Combo "hereda" automáticamente toda la
--       atomicidad, concurrencia, expiración e idempotencia ya construidas
--       en Fase 1/4A sin duplicar una sola línea de esa lógica.
--     - Atomicidad de carrito mixto (camiseta + gorra + Combo a la vez):
--       sigue siendo el mismo mecanismo de siempre — si CUALQUIER
--       reserva falla (de cualquier tipo, incluido un componente de
--       Combo), el RAISE EXCEPTION de esa rama aborta TODA la función y
--       Postgres revierte cualquier reserva ya aplicada a items/componentes
--       anteriores del mismo carrito, en la misma transacción. "Dos
--       clientes comprando el último Combo simultáneamente" y "venta
--       individual del último componente mientras alguien compra el Combo"
--       se resuelven exactamente igual que hoy resuelve "dos clientes
--       comprando la última camiseta": ambos casos compiten por el mismo
--       UPDATE...WHERE atómico sobre la misma fila de tshirt_variant_stock/
--       cap_variant_stock — uno gana, el otro recibe FALSE y su checkout
--       aborta con "No hay stock disponible".
--
--   stock_reservation_items gana `source_combo_id` (nullable, ON DELETE SET
--   NULL): trazabilidad pura para Admin/soporte ("esta reserva de camiseta
--   X, ¿vino de una compra directa o es parte de un Combo?") — NULL para
--   líneas de tshirt/cap directas (comportamiento sin cambios), poblado
--   únicamente para líneas generadas por un componente de Combo. No
--   participa de ninguna lógica de negocio (transition_stock_reservation no
--   la lee ni la necesita): es solo para que un humano pueda auditar el
--   origen de una reserva sin tener que adivinar.
--
--   Validaciones nuevas dentro de la rama 'combo' (antes de intentar
--   reservar cualquier componente): un combo_tshirt_items.color sin fijar
--   (NULL, ver migración de la columna) o cuyo color+talla no exista como
--   tshirt_variants real aborta la línea completa con el mismo mensaje
--   genérico ya usado en el resto de la función ("Uno de los productos del
--   carrito ya no está disponible") — un Combo mal configurado en Admin
--   nunca debe poder comprarse silenciosamente sin descontar el inventario
--   correcto.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. stock_reservation_items: trazabilidad opcional hacia el Combo que
-- originó la línea (solo informativo, ver contexto arriba)
-- ============================================================
ALTER TABLE public.stock_reservation_items
  ADD COLUMN IF NOT EXISTS source_combo_id UUID REFERENCES public.combo(id) ON DELETE SET NULL;

COMMENT ON COLUMN public.stock_reservation_items.source_combo_id IS 'Trazabilidad informativa: si esta línea de reserva fue generada por un componente de Combo, el id de ese Combo (ver prepare_wompi_payment, rama product_type=''combo''). NULL para líneas de camiseta/gorra compradas directamente (sin cambios de comportamiento). No participa de ninguna lógica de negocio — transition_stock_reservation/release_expired_stock_reservations no la leen.';


-- ============================================================
-- 2. prepare_wompi_payment — rama ''combo'' ahora reserva stock real
-- ============================================================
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
  p_items                      JSONB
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
  v_newsletter_confirmed           BOOLEAN;
  v_already_purchased              BOOLEAN;
  v_newsletter_pct                 SMALLINT;
  v_newsletter_eligible            BOOLEAN;
  v_subtotal_total                 NUMERIC := 0; -- SUM(precio_base * qty) real
  v_promo_discount_total           NUMERIC := 0; -- SUM((base - final) * qty) real
  v_newsletter_discount_total      NUMERIC := 0;
  v_newsletter_applied_pct         SMALLINT;
  v_shipping_cost                  NUMERIC := 0; -- sin lógica de envío todavía, igual que create_checkout_order
  v_final_total                    NUMERIC;
  v_checkout_payload               JSONB;
  -- ---- Reservas de stock (camisetas, gorras y ahora componentes de Combo) ----
  v_reservation_items              JSONB := '[]'::jsonb;
  v_reservation_id                 UUID;
  v_reservation_minutes            INT;
  -- ---- Resolución de componentes de un Combo (nuevo) ----
  v_combo_tshirt_component         RECORD;
  v_combo_cap_component            RECORD;
  v_combo_variant_id                UUID;
BEGIN
  IF p_items IS NULL OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'El carrito está vacío';
  END IF;

  IF v_customer_email IS NULL THEN
    RAISE EXCEPTION 'El correo del comprador es requerido';
  END IF;

  v_email_lower := lower(v_customer_email);

  -- ---- Elegibilidad Newsletter (sin cambios) ----
  SELECT EXISTS (
    SELECT 1 FROM public.newsletter_subscribers
    WHERE lower(email) = v_email_lower AND status = 'confirmed'
  ) INTO v_newsletter_confirmed;

  SELECT EXISTS (
    SELECT 1
    FROM public.orders o
    WHERE lower(trim(o.customer_email)) = v_email_lower AND o.paid_at IS NOT NULL
  ) INTO v_already_purchased;

  SELECT discount_percentage INTO v_newsletter_pct FROM public.newsletter_settings WHERE newsletter_settings.id = 1;

  v_newsletter_eligible := v_newsletter_confirmed AND NOT v_already_purchased;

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

      -- Combos no participan de promociones en este alcance (mismo criterio
      -- y mismo motivo que la rama 'cap': promotion_products no resuelve
      -- descuentos de Combo en el checkout todavía) — precio final = precio
      -- base siempre.
      v_item_discounted_price := NULL;

      -- ---- Reserva atómica de TODOS los componentes reales del Combo
      -- (NUEVO — antes "Combos no participan de stock en esta fase"). Cada
      -- componente se reserva por (cantidad_requerida_del_componente ×
      -- cantidad_de_combos_comprados), usando exactamente las mismas
      -- funciones atómicas que ya usan las ramas 'tshirt'/'cap' — ningún
      -- mecanismo nuevo, ver contexto de esta migración. ----
      FOR v_combo_tshirt_component IN
        SELECT cti.tshirt_id, cti.color, cti.quantity, t.name AS product_name
        FROM public.combo_tshirt_items cti
        JOIN public.tshirt t ON t.id = cti.tshirt_id
        WHERE cti.combo_id = v_item_product_id
      LOOP
        IF v_combo_tshirt_component.color IS NULL THEN
          -- Combo sin color fijado para esta camiseta (pendiente de
          -- configurar en Admin, ver 20260913000000): nunca vendible.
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

      -- Gorras no participan de promociones en este alcance
      -- (promotion_products no tiene columna cap_id): precio final =
      -- precio base siempre. Se fija a NULL explícito (no queda el
      -- valor de una iteración previa del loop, a diferencia del SELECT
      -- MIN(...) de la rama tshirt, que siempre devuelve una fila).
      v_item_discounted_price := NULL;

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

    IF v_newsletter_eligible AND v_newsletter_pct IS NOT NULL AND v_item_discounted_price IS NULL THEN
      v_newsletter_discount_total := v_newsletter_discount_total
        + ROUND(v_item_base_price * v_item_quantity * v_newsletter_pct / 100.0, 2);
    END IF;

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

  v_newsletter_applied_pct := CASE WHEN v_newsletter_discount_total > 0 THEN v_newsletter_pct END;

  v_final_total := GREATEST(v_subtotal_total - v_promo_discount_total - v_newsletter_discount_total, 0) + v_shipping_cost;

  -- No secuencial a propósito (ver comentario de la tabla): identifica el
  -- intento en la URL pública de retorno. gen_random_uuid(): built-in de
  -- pg_catalog, sin dependencia de extensiones (ver
  -- 20260903000000_fix_prepare_wompi_payment_uuid_search_path.sql).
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
    -- ver contexto de esta migración). source_combo_id viene del item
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

COMMENT ON FUNCTION public.prepare_wompi_payment IS 'Punto de entrada del checkout: recalcula el precio real server-side (tshirt, cap o combo según product_type) y guarda un snapshot ya preciado en payment_attempts. Para items de camiseta y gorra, reserva stock atómicamente (reserve_tshirt_variant_stock / reserve_cap_variant_stock). Para items de Combo, reserva el stock real de TODOS sus componentes (cada camiseta resuelta por combo_tshirt_items.color + la talla elegida del Combo, cada gorra vía combo_cap_items), multiplicado por cantidad_requerida × cantidad_de_combos — un Combo nunca tiene inventario propio. Todas las reservas (directas y de componentes de Combo) crean stock_reservations/stock_reservation_items en la misma transacción — si CUALQUIER línea o componente no alcanza a reservarse, aborta toda la función y Postgres revierte cualquier reserva parcial ya aplicada. NO crea ningún pedido — eso solo ocurre en finalize_wompi_payment_attempt cuando Wompi confirma el pago aprobado (que no requiere ningún cambio: consume/libera stock_reservation_items de forma genérica, sin importar si la línea vino de un Combo).';

REVOKE ALL ON FUNCTION public.prepare_wompi_payment FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_wompi_payment TO authenticated, anon;

COMMIT;
