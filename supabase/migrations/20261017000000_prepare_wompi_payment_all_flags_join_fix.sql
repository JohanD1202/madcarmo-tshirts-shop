-- ============================================================
-- Migration: bugfix — promociones "todas las camisetas/gorras" sin
-- targets manuales no descontaban en el checkout real
-- ============================================================
-- Bug reportado:
--   Una promoción configurada como "Aplicar a todas las camisetas" (o
--   "...gorras") SIN ningún otro target manual (sin categoría/etiqueta/
--   género/producto puntual agregado) se mostraba correctamente descontada
--   en la tienda/carrito, pero NO se descontaba al preparar el pago real
--   (prepare_wompi_payment) — el monto cobrado por Wompi terminaba siendo el
--   precio completo.
--
-- Causa raíz:
--   Las ramas `tshirt`/`cap` de prepare_wompi_payment (ver
--   20261016000000_promotion_all_combos_flag.sql, la versión previa a esta)
--   calculan el precio con descuento así:
--
--     FROM public.promotion_products pp
--     JOIN public.promotions pr ON pr.id = pp.promotion_id
--     WHERE ... AND (pp.tshirt_id = X OR ... OR pr.applies_to_all_tshirts)
--
--   Es un INNER JOIN: solo puede devolver filas de `promotions` que tengan
--   AL MENOS una fila hija en `promotion_products`. Una promoción con
--   `applies_to_all_tshirts = true` (o `applies_to_all_caps`) y CERO filas
--   en `promotion_products` — el caso normal al crear una promoción
--   marcando únicamente el checkbox "todas", sin agregar ningún otro
--   target — queda completamente fuera del resultado del JOIN. La condición
--   `OR pr.applies_to_all_tshirts` nunca llega a evaluarse para esa fila,
--   porque no hay ninguna fila que evaluar.
--
--   Confirmado que la capa de storefront (getTshirtIdsOnSale/
--   getActivePromotionsForProducts/getCapIdsOnSale/getActivePromotionsForCaps
--   en lib/services/promotions_service.ts) NO tiene este bug: esas funciones
--   parten de `promotions` (ya traídas por getPromotions()) y filtran
--   `applies_to_all_tshirts`/`applies_to_all_caps` directamente en
--   TypeScript, sin depender de ninguna fila de `promotion_products` — por
--   eso la tienda mostraba el descuento correctamente mientras el checkout
--   real lo perdía. No hace falta ningún cambio en TypeScript para este fix.
--
--   La rama `combo` (agregada en 20261016000000) ya se escribió sin este
--   bug (`FROM promotions pr ... WHERE pr.applies_to_all_combos OR
--   EXISTS(...)`) — este mismo patrón es el que se aplica ahora a
--   tshirt/cap.
--
-- Corrección:
--   Mismo patrón que la rama `combo`: reemplazar
--   `FROM promotion_products pp JOIN promotions pr ON ...` por
--   `FROM promotions pr WHERE ... AND (pr.applies_to_all_* OR EXISTS(
--     SELECT 1 FROM promotion_products pp WHERE pp.promotion_id = pr.id
--     AND <mismo target directo/heredado de antes>))`.
--
--   Esto es EQUIVALENTE al JOIN anterior para toda promoción que SÍ tenga
--   al menos una fila de target (directo o heredado): el EXISTS encuentra
--   exactamente las mismas filas que el JOIN encontraba, así que el
--   comportamiento ya existente (target manual, herencia por colección/
--   etiqueta/género, combinación de bandera "todas" + targets manuales de
--   OTRO tipo) no cambia. La única diferencia observable es que ahora
--   `pr.applies_to_all_tshirts`/`pr.applies_to_all_caps` también se evalúan
--   cuando la promoción no tiene ninguna fila en promotion_products — que es
--   exactamente el caso que estaba roto.
--
--   No se toca la rama de envío gratis (más abajo en la misma función): esa
--   consulta YA partía de `FROM promotions pr` sin JOIN, así que nunca tuvo
--   este bug (confirmado por revisión línea por línea).
--
-- Alcance (mínimo posible):
--   Firma sin cambios (18 parámetros, igual que 20261016000000) — CREATE OR
--   REPLACE reemplaza la función existente directamente, sin DROP FUNCTION
--   previo. El cuerpo se reproduce BYTE A BYTE desde 20261016000000 con
--   ÚNICAMENTE 2 cambios: las 2 consultas SELECT MIN(...) de las ramas
--   `cap` y `tshirt` (ver arriba). Ninguna otra rama, guarda de seguridad,
--   cálculo de envío, cupón, reserva de stock o inserción se modifica.
-- ============================================================

BEGIN;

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
  p_discount_code              TEXT DEFAULT NULL,
  p_ga_client_id               TEXT DEFAULT NULL,
  p_ga_session_id              TEXT DEFAULT NULL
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

  -- SEGURIDAD (Fase 2 · M5): tope defensivo de líneas — evita un payload
  -- JSON enorme vía la RPC pública. Un carrito real no llega a 50 líneas.
  IF jsonb_array_length(p_items) > 50 THEN
    RAISE EXCEPTION 'El carrito tiene demasiados productos';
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

    -- SEGURIDAD (Fase 2 · M5): tope duro por línea. El límite real por
    -- variante lo sigue imponiendo reserve_*_variant_stock contra el stock
    -- disponible; este tope acota además las variantes NO rastreadas (stock
    -- "ilimitado" para made-to-order) y descarta cantidades absurdas antes
    -- de reservar nada.
    IF v_item_quantity > 100 THEN
      RAISE EXCEPTION 'La cantidad de "%" supera el máximo permitido', COALESCE(v_item->>'product_name', 'un producto');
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

      -- SEGURIDAD (Fase 2 · M5): comprabilidad = misma regla que la ficha
      -- pública de combo (getComboBySlug onlyPublic): is_visible. Un combo
      -- oculto no se puede comprar aunque se conozca su id.
      IF NOT EXISTS (SELECT 1 FROM public.combo WHERE id = v_item_product_id AND is_visible) THEN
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

      -- Descuento de promoción vigente para este Combo — targets combo_id
      -- directos + bandera applies_to_all_combos (SIN herencia por
      -- colección/etiqueta/género: Combos nunca tuvo eso, ver
      -- 20260830010000_combo_promotion_targets.sql). Sin cambios en esta
      -- migración (ya usaba el patrón EXISTS correcto desde 20261016000000).
      SELECT MIN(
        CASE pr.discount_type
          WHEN 'percentage'   THEN GREATEST(v_item_base_price - (v_item_base_price * pr.discount_value / 100.0), 0)
          WHEN 'fixed_amount' THEN GREATEST(v_item_base_price - pr.discount_value, 0)
        END
      ) INTO v_item_discounted_price
      FROM public.promotions pr
      WHERE pr.active
        AND pr.discount_type IN ('percentage', 'fixed_amount')
        AND (pr.starts_at IS NULL OR pr.starts_at <= NOW())
        AND (pr.ends_at IS NULL OR pr.ends_at >= NOW())
        AND (
          pr.applies_to_all_combos
          OR EXISTS (
            SELECT 1 FROM public.promotion_products pp
            WHERE pp.promotion_id = pr.id AND pp.combo_id = v_item_product_id
          )
        );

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

      -- SEGURIDAD (Fase 2 · M5): comprabilidad = misma regla que la ficha
      -- pública de gorra (getCapBySlug onlyPublic): is_visible.
      IF NOT EXISTS (SELECT 1 FROM public.cap WHERE id = v_item_product_id AND is_visible) THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      SELECT variant.size INTO v_item_size
      FROM public.cap_variants variant
      WHERE variant.id = v_item_variant_id AND variant.cap_id = v_item_product_id;

      IF v_item_size IS NULL THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

      -- SEGURIDAD (Fase 2 · M5): la variante debe seguir habilitada.
      IF NOT EXISTS (
        SELECT 1 FROM public.cap_variants
        WHERE id = v_item_variant_id AND cap_id = v_item_product_id AND available
      ) THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

      -- BUGFIX (20261017000000): descuento de promoción vigente para esta
      -- gorra — targets cap_id directos + bandera applies_to_all_caps (SIN
      -- herencia por colección/etiqueta/género: así lo define el modelo de
      -- datos para Gorras, ver 20261003000000). Antes: `FROM
      -- promotion_products pp JOIN promotions pr` — un INNER JOIN que
      -- excluía cualquier promoción con applies_to_all_caps = true y CERO
      -- filas en promotion_products (el caso normal de "aplicar a todas las
      -- gorras" sin ningún otro target), así que esa promoción nunca se
      -- descontaba en el checkout real aunque sí se mostrara en la tienda
      -- (ver cabecera de esta migración). Ahora: se parte de `promotions`
      -- y el target directo se resuelve con un EXISTS correlacionado —
      -- mismo resultado que el JOIN para toda promoción que SÍ tenga una
      -- fila de target, y ADEMÁS evalúa correctamente applies_to_all_caps
      -- cuando no hay ninguna. Mismo patrón que la rama `combo`. Misma
      -- elección MIN(...) y mismo criterio "vigente ahora" que antes. NULL
      -- explícito si ninguna aplica (no arrastra el valor de una iteración
      -- previa).
      SELECT MIN(
        CASE pr.discount_type
          WHEN 'percentage'   THEN GREATEST(v_item_base_price - (v_item_base_price * pr.discount_value / 100.0), 0)
          WHEN 'fixed_amount' THEN GREATEST(v_item_base_price - pr.discount_value, 0)
        END
      ) INTO v_item_discounted_price
      FROM public.promotions pr
      WHERE pr.active
        AND pr.discount_type IN ('percentage', 'fixed_amount')
        AND (pr.starts_at IS NULL OR pr.starts_at <= NOW())
        AND (pr.ends_at IS NULL OR pr.ends_at >= NOW())
        AND (
          pr.applies_to_all_caps
          OR EXISTS (
            SELECT 1 FROM public.promotion_products pp
            WHERE pp.promotion_id = pr.id AND pp.cap_id = v_item_product_id
          )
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

      -- SEGURIDAD (Fase 2 · M5): comprabilidad = misma regla que la ficha
      -- pública de camiseta (getTshirtBySlug onlyPublic / getActiveCategoryTshirtIds
      -- en tshirts_datasource_impl.ts): is_visible Y al menos una categoría activa.
      IF NOT EXISTS (SELECT 1 FROM public.tshirt WHERE id = v_item_product_id AND is_visible)
         OR NOT EXISTS (
           SELECT 1
           FROM public.tshirt_categories tc
           JOIN public.categories c ON c.id = tc.category_id
           WHERE tc.tshirt_id = v_item_product_id AND c.active
         ) THEN
        RAISE EXCEPTION 'Uno de los productos del carrito ya no está disponible';
      END IF;

      SELECT variant.color, variant.size INTO v_item_color, v_item_size
      FROM public.tshirt_variants variant
      WHERE variant.id = v_item_variant_id AND variant.tshirt_id = v_item_product_id;

      IF v_item_color IS NULL THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

      -- SEGURIDAD (Fase 2 · M5): la variante debe seguir habilitada.
      IF NOT EXISTS (
        SELECT 1 FROM public.tshirt_variants
        WHERE id = v_item_variant_id AND tshirt_id = v_item_product_id AND available
      ) THEN
        RAISE EXCEPTION 'Una de las variantes del carrito ya no está disponible';
      END IF;

      -- BUGFIX (20261017000000): mismo cambio que la rama `cap` de arriba,
      -- ahora para camiseta — antes `FROM promotion_products pp JOIN
      -- promotions pr` excluía toda promoción con applies_to_all_tshirts =
      -- true y CERO filas en promotion_products. El EXISTS correlacionado
      -- preserva EXACTAMENTE el mismo conjunto de promociones que ya
      -- funcionaba (target directo por tshirt_id, heredado por categoría/
      -- etiqueta/género) y además evalúa correctamente
      -- applies_to_all_tshirts cuando no hay ninguna fila.
      SELECT MIN(
        CASE pr.discount_type
          WHEN 'percentage'   THEN GREATEST(v_item_base_price - (v_item_base_price * pr.discount_value / 100.0), 0)
          WHEN 'fixed_amount' THEN GREATEST(v_item_base_price - pr.discount_value, 0)
        END
      ) INTO v_item_discounted_price
      FROM public.promotions pr
      WHERE pr.active
        AND pr.discount_type IN ('percentage', 'fixed_amount')
        AND (pr.starts_at IS NULL OR pr.starts_at <= NOW())
        AND (pr.ends_at IS NULL OR pr.ends_at >= NOW())
        AND (
          pr.applies_to_all_tshirts
          OR EXISTS (
            SELECT 1 FROM public.promotion_products pp
            WHERE pp.promotion_id = pr.id
              AND (
                pp.tshirt_id = v_item_product_id
                OR pp.category_id IN (SELECT category_id FROM public.tshirt_categories WHERE tshirt_id = v_item_product_id)
                OR pp.tag_id IN (SELECT tag_id FROM public.tshirt_tags WHERE tshirt_id = v_item_product_id)
                OR pp.gender_id IN (SELECT gender_id FROM public.tshirt_genders WHERE tshirt_id = v_item_product_id)
              )
          )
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
  -- gratis vigente? Sin cambios en esta migración: esta consulta YA partía
  -- de `FROM promotions pr` (nunca tuvo el bug del JOIN, ver cabecera).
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
        OR (pr.applies_to_all_combos AND cardinality(v_ship_combo_ids) > 0)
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

  -- ga_client_id/ga_session_id se persisten tal cual llegaron (NULL si no se
  -- capturaron) — sin cambios respecto a 20261014000000.
  INSERT INTO public.payment_attempts (
    reference, profile_id, checkout_payload, amount_in_cents, currency, status,
    ga_client_id, ga_session_id
  )
  VALUES (
    v_reference, v_profile_id, v_checkout_payload, ROUND(v_final_total * 100)::BIGINT, 'COP', 'pending',
    p_ga_client_id, p_ga_session_id
  )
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

COMMENT ON FUNCTION public.prepare_wompi_payment IS 'Punto de entrada del checkout: recalcula el precio real server-side (tshirt, cap o combo según product_type), verifica de forma autoritativa un cupón de descuento opcional (p_discount_code, ver evaluate_discount_code) y guarda un snapshot ya preciado en payment_attempts. Camisetas, gorras y combos aplican el MIN de sus promociones vigentes, incluyendo applies_to_all_tshirts/applies_to_all_caps/applies_to_all_combos — las 3 banderas "todas" se evalúan correctamente incluso sin ninguna fila en promotion_products (bugfix 20261017000000; antes tshirt/cap dependían de un INNER JOIN que las excluía en ese caso). Calcula el costo de envío server-side (shipping_settings + shipping_free_cities). SEGURIDAD FASE 2 (M5): valida que cada línea sea COMPRABLE bajo las mismas reglas de la tienda pública (tshirt: is_visible + categoría activa; cap/combo: is_visible; variante: available), acota la cantidad por línea (<= 100) y el número de líneas (<= 50) — SIN tocar el cálculo de precio/promos/cupón/envío. MEDICIÓN GA4 (20261014000000): p_ga_client_id/p_ga_session_id, ambos opcionales y best-effort, se persisten tal cual en payment_attempts.ga_client_id/ga_session_id. NO crea ningún pedido ni redime ningún cupón — eso solo ocurre en finalize_wompi_payment_attempt cuando Wompi confirma el pago aprobado.';

REVOKE ALL ON FUNCTION public.prepare_wompi_payment FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.prepare_wompi_payment TO authenticated, anon;

COMMIT;
