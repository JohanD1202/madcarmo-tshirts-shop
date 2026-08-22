-- ============================================================
-- Verificación manual — order_items: variant_id con FK real por tipo de
-- producto (causa raíz confirmada de "Wompi aprueba pero el pedido de
-- gorra no se crea": order_items_variant_id_fkey apuntaba SOLO a
-- tshirt_variants desde antes de que este proyecto tuviera migraciones
-- versionadas, y nunca se corrigió en las Fases 1-4A)
-- ============================================================
-- NO es una migración: pégalo en el SQL Editor de Supabase DESPUÉS de
-- aplicar, en orden, 20260910000000, 20260911000000 y
-- 20260912000000_order_items_variant_fk_per_product_type.sql.
--
-- TEST 2/3 usan la gorra real "Gorra negra 1" (reference MDCG-0005,
-- price 49900) que se pidió explícitamente. La especificación original
-- listó el mismo UUID para cap_id y cap_variant_id
-- (8fdacaf3-3ab9-466a-8505-33038b1220c8) — eso parece un error de copiado
-- (cap.id y cap_variants.id son conceptualmente distintos, y no tengo
-- acceso a la base real para confirmar que coinciden por coincidencia),
-- así que este script resuelve cap_id y cap_variant_id de forma
-- independiente por `reference = 'MDCG-0005'` en vez de asumir el UUID
-- literal — más robusto y verificable por cualquiera que lo corra.
-- ============================================================

-- ============================================================
-- TEST 1 — CAMISETA (referencia: debe seguir funcionando exactamente
-- igual que antes de esta migración).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_tshirt_variant_id UUID;
  v_tshirt_id         UUID;
  v_tshirt_name       TEXT;
  v_tshirt_price      NUMERIC;
  v_reference         TEXT;
  v_amount            BIGINT;
  v_order_id          UUID;
  v_attempt_status    TEXT;
BEGIN
  SELECT tv.id, tv.tshirt_id, t.name, t.price
  INTO v_tshirt_variant_id, v_tshirt_id, v_tshirt_name, v_tshirt_price
  FROM public.tshirt_variants tv JOIN public.tshirt t ON t.id = tv.tshirt_id
  ORDER BY tv.id LIMIT 1;

  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_tshirt_variant_id, 5, 0);

  SELECT reference, amount_in_cents INTO v_reference, v_amount
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-orderitems-tshirt@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', v_tshirt_name, 'image_url', 'https://example.com/x.webp'
    ))
  );

  ASSERT (SELECT on_hand FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 5, 'on_hand tras reservar debe seguir en 5';
  ASSERT (SELECT reserved FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 1, 'reserved = 1 tras reservar';

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-orderitems-tshirt', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NOT NULL, 'TEST 1: order creado';
  ASSERT v_attempt_status = 'approved', 'TEST 1: attempt_status = approved';
  ASSERT (SELECT COUNT(*) FROM public.order_items WHERE order_id = v_order_id) = 1, 'TEST 1: order_item creado';
  ASSERT (SELECT payment.status FROM public.payment WHERE order_id = v_order_id) = 'approved', 'TEST 1: payment = approved';
  ASSERT (SELECT status FROM public.stock_reservations WHERE payment_attempt_id = (SELECT id FROM public.payment_attempts WHERE reference = v_reference)) = 'consumed', 'TEST 1: reservation = consumed';
  ASSERT (SELECT on_hand FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 4, 'TEST 1: on_hand = 4';
  ASSERT (SELECT reserved FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 0, 'TEST 1: reserved = 0';
  ASSERT (SELECT COUNT(*) FROM public.inventory_movements WHERE order_id = v_order_id) = 1, 'TEST 1: inventory_movement = 1';
  ASSERT EXISTS (SELECT 1 FROM public.inventory_movements WHERE order_id = v_order_id AND quantity_delta = -1 AND product_type = 'tshirt'), 'TEST 1: quantity_delta=-1, product_type=tshirt';

  -- Nuevo modelo: tshirt_variant_id poblado y coincide con la variante
  -- real; cap_variant_id NULL; variant_id histórico sin tocar.
  ASSERT EXISTS (
    SELECT 1 FROM public.order_items
    WHERE order_id = v_order_id
      AND tshirt_variant_id = v_tshirt_variant_id
      AND cap_variant_id IS NULL
      AND variant_id = v_tshirt_variant_id
  ), 'TEST 1: order_items.tshirt_variant_id = variante real, cap_variant_id NULL';

  RAISE NOTICE 'TEST 1 (CAMISETA) OK';
END $$;

ROLLBACK;


-- ============================================================
-- TEST 2 + TEST 3 — GORRA real "Gorra negra 1" (MDCG-0005, $49.900):
-- flujo completo APPROVED + idempotencia. Esta es la prueba que
-- reproduce EXACTAMENTE el bug reportado (FK order_items_variant_id_fkey
-- -> tshirt_variants) si se corre contra el esquema ANTES de aplicar
-- 20260912000000: fallaría en el INSERT de order_items con [23503].
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_id            UUID;
  v_cap_variant_id    UUID;
  v_cap_name          TEXT;
  v_cap_price         NUMERIC;
  v_reference         TEXT;
  v_amount            BIGINT;
  v_attempt_id        UUID;
  v_order_id          UUID;
  v_order_id_2        UUID;
  v_attempt_status    TEXT;
  v_count             INT;
BEGIN
  SELECT c.id, c.name, c.price INTO v_cap_id, v_cap_name, v_cap_price
  FROM public.cap c WHERE c.reference = 'MDCG-0005';

  IF v_cap_id IS NULL THEN
    RAISE EXCEPTION 'No se encontró la gorra reference=MDCG-0005 ("Gorra negra 1") — ajusta este script a un producto de prueba real antes de correrlo';
  END IF;

  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv WHERE cv.cap_id = v_cap_id LIMIT 1;

  ASSERT v_cap_name = 'Gorra negra 1', format('Se esperaba "Gorra negra 1", se encontró "%"', v_cap_name);
  ASSERT v_cap_price = 49900, format('Se esperaba price=49900, se encontró %', v_cap_price);

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  -- ---- prepare_wompi_payment con product_type='cap' ----
  SELECT attempt_id, reference, amount_in_cents INTO v_attempt_id, v_reference, v_amount
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-orderitems-gorra@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
      'quantity', 1, 'unit_price', v_cap_price, 'product_name', v_cap_name, 'image_url', 'https://example.com/y.webp'
    ))
  );

  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5, 'TEST 2: on_hand tras reservar sigue en 5';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 1, 'TEST 2: reserved = 1 tras reservar';
  RAISE NOTICE 'TEST 2: reserva OK -> on_hand=5, reserved=1';

  -- ---- APPROVED: acá es donde el bug original reventaba ----
  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-orderitems-gorra', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NOT NULL, 'TEST 2: APPROVED debía crear exactamente 1 order (si esto falla con [23503] order_items_variant_id_fkey, la migración 20260912000000 no está aplicada)';
  ASSERT v_attempt_status = 'approved', 'TEST 2: attempt_status = approved';

  ASSERT (SELECT COUNT(*) FROM public.orders WHERE id = v_order_id) = 1, 'TEST 2: exactamente 1 order';
  ASSERT (SELECT COUNT(*) FROM public.order_items WHERE order_id = v_order_id) = 1, 'TEST 2: exactamente 1 order_item';
  ASSERT (SELECT product_type FROM public.order_items WHERE order_id = v_order_id) = 'cap', 'TEST 2: order_item.product_type = cap';

  -- Referencia correcta según el NUEVO modelo: cap_variant_id poblado y
  -- coincide con la variante real; tshirt_variant_id NULL.
  ASSERT EXISTS (
    SELECT 1 FROM public.order_items
    WHERE order_id = v_order_id
      AND cap_variant_id = v_cap_variant_id
      AND tshirt_variant_id IS NULL
      AND variant_id = v_cap_variant_id
  ), 'TEST 2: order_items.cap_variant_id = variante real de la gorra, tshirt_variant_id NULL';

  ASSERT (SELECT payment.status FROM public.payment WHERE order_id = v_order_id) = 'approved', 'TEST 2: payment = approved';
  ASSERT (SELECT status FROM public.stock_reservations WHERE payment_attempt_id = v_attempt_id) = 'consumed', 'TEST 2: reservation = consumed';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'TEST 2: on_hand = 4';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'TEST 2: reserved = 0';
  ASSERT (SELECT COUNT(*) FROM public.inventory_movements WHERE order_id = v_order_id) = 1, 'TEST 2: exactamente 1 inventory_movement';
  ASSERT EXISTS (
    SELECT 1 FROM public.inventory_movements
    WHERE order_id = v_order_id AND quantity_delta = -1 AND product_type = 'cap'
  ), 'TEST 2: quantity_delta=-1, product_type=cap';
  RAISE NOTICE 'TEST 2 (GORRA) OK -> order+order_item(cap_variant_id correcto)+payment approved+reservation consumed+on_hand=4+reserved=0+1 inventory_movement';

  -- ---- TEST 3: idempotencia — el mismo APPROVED dos veces ----
  SELECT order_id INTO v_order_id_2
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-orderitems-gorra', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  ASSERT v_order_id_2 = v_order_id, 'TEST 3: el segundo APPROVED debe devolver el MISMO order_id';

  SELECT COUNT(*) INTO v_count FROM public.orders WHERE id = v_order_id;
  ASSERT v_count = 1, 'TEST 3: sigue existiendo 1 solo order';
  SELECT COUNT(*) INTO v_count FROM public.payment WHERE order_id = v_order_id;
  ASSERT v_count = 1, 'TEST 3: 1 solo payment (no se creó otro)';
  SELECT COUNT(*) INTO v_count FROM public.order_items WHERE order_id = v_order_id;
  ASSERT v_count = 1, 'TEST 3: 1 solo order_item (no se creó otro)';
  SELECT COUNT(*) INTO v_count FROM public.inventory_movements WHERE order_id = v_order_id;
  ASSERT v_count = 1, 'TEST 3: 1 solo inventory_movement (no se creó otro)';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'TEST 3: on_hand permanece en 4';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'TEST 3: reserved permanece en 0';
  RAISE NOTICE 'TEST 3 (IDEMPOTENCIA GORRA) OK';
END $$;

ROLLBACK;


-- ============================================================
-- TEST 4 — FALLO INTERNO + reintento seguro con la MISMA reserva (mismo
-- criterio que finalize_wompi_payment_recovery.sql Bloque 11, re-verificado
-- acá contra el modelo corregido de order_items).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_cap_id         UUID;
  v_attempt_id     UUID;
  v_reservation_id UUID;
  v_reference      TEXT := 'PAY-verificacion-orderitems-fallo';
  v_order_id       UUID;
  v_attempt_status TEXT;
  v_last_error     TEXT;
BEGIN
  SELECT c.id INTO v_cap_id FROM public.cap c WHERE c.reference = 'MDCG-0005';
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv WHERE cv.cap_id = v_cap_id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  INSERT INTO public.payment_attempts (reference, checkout_payload, amount_in_cents, currency, status)
  VALUES (
    v_reference,
    jsonb_build_object(
      'recipient_name', 'Cliente Prueba', 'shipping_department', 'Antioquia', 'shipping_city', 'Medellín',
      'shipping_address', 'Calle falsa 123', 'shipping_neighborhood', 'El Poblado', 'shipping_phone', '3001234567',
      'customer_name', 'Cliente Prueba', 'customer_email', 'verificacion-orderitems-fallo@example.com',
      'customer_document', '123456789', 'customer_phone', '3001234567',
      'subtotal', 49900, 'discount', 0, 'newsletter_discount', 0, 'shipping_cost', 0,
      'total', 'no-es-un-numero',
      'items', jsonb_build_array(jsonb_build_object(
        'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
        'quantity', 1, 'unit_price', 49900, 'product_name', 'Gorra negra 1', 'image_url', 'https://example.com/y.webp'
      ))
    ),
    4990000, 'COP', 'pending'
  )
  RETURNING id INTO v_attempt_id;

  INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
  VALUES (v_attempt_id, 'active', NOW() + INTERVAL '15 minutes')
  RETURNING id INTO v_reservation_id;

  INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity)
  VALUES (v_reservation_id, 'cap', v_cap_variant_id, 1);

  UPDATE public.cap_variant_stock SET reserved = 1 WHERE variant_id = v_cap_variant_id;

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-orderitems-fallo', 'APPROVED', 4990000, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NULL, 'TEST 4: primer intento (fallo interno) NO debe crear pedido';
  ASSERT v_attempt_status = 'error', 'TEST 4: attempt_status = error';
  ASSERT (SELECT COUNT(*) FROM public.orders WHERE customer_email = 'verificacion-orderitems-fallo@example.com') = 0, 'TEST 4: 0 orders';
  ASSERT (SELECT COUNT(*) FROM public.order_items oi JOIN public.orders o ON o.id = oi.order_id WHERE o.customer_email = 'verificacion-orderitems-fallo@example.com') = 0, 'TEST 4: 0 order_items parciales';
  ASSERT (SELECT COUNT(*) FROM public.payment p JOIN public.orders o ON o.id = p.order_id WHERE o.customer_email = 'verificacion-orderitems-fallo@example.com') = 0, 'TEST 4: 0 payments parciales';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5, 'TEST 4: on_hand intacto';

  SELECT last_error INTO v_last_error FROM public.payment_attempts WHERE id = v_attempt_id;
  ASSERT v_last_error LIKE '[22P02]%', format('TEST 4: last_error debía empezar por [22P02], llegó: %', v_last_error);

  ASSERT (SELECT status FROM public.stock_reservations WHERE id = v_reservation_id) = 'active', 'TEST 4: reserva sigue active (dentro del TTL) tras el fallo';
  RAISE NOTICE 'TEST 4 (parte 1, fallo interno) OK -> sin order/payment/order_item parcial, on_hand intacto, last_error=%, reserva sigue active', v_last_error;

  -- ---- Reintento: se corrige la causa y se reintenta el MISMO APPROVED ----
  UPDATE public.payment_attempts
  SET checkout_payload = jsonb_set(checkout_payload, '{total}', '49900'::jsonb)
  WHERE id = v_attempt_id;

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-orderitems-fallo', 'APPROVED', 4990000, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NOT NULL, 'TEST 4: el reintento (causa corregida, reserva todavía válida) SÍ debía crear el pedido';
  ASSERT v_attempt_status = 'approved', 'TEST 4: attempt_status = approved en el reintento';
  ASSERT (SELECT status FROM public.stock_reservations WHERE id = v_reservation_id) = 'consumed', 'TEST 4: la MISMA reserva queda consumed';
  ASSERT EXISTS (
    SELECT 1 FROM public.order_items WHERE order_id = v_order_id AND cap_variant_id = v_cap_variant_id AND tshirt_variant_id IS NULL
  ), 'TEST 4: order_item del reintento también respeta el nuevo modelo (cap_variant_id correcto)';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'TEST 4: on_hand descontado una sola vez (5 -> 4)';
  ASSERT (SELECT COUNT(*) FROM public.inventory_movements WHERE order_id = v_order_id) = 1, 'TEST 4: exactamente 1 inventory_movement (el intento fallido no generó ninguno)';
  RAISE NOTICE 'TEST 4 (parte 2, reintento) OK -> pedido creado con la MISMA reserva, order_items correcto, on_hand descontado una sola vez';
END $$;

ROLLBACK;


-- ============================================================
-- TEST 5 — RESERVA EXPIRADA: el reintento nunca debe crear un pedido si
-- la reserva ya venció.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_cap_id         UUID;
  v_attempt_id     UUID;
  v_reservation_id UUID;
  v_reference      TEXT := 'PAY-verificacion-orderitems-expirada';
  v_order_id       UUID;
  v_attempt_status TEXT;
BEGIN
  SELECT c.id INTO v_cap_id FROM public.cap c WHERE c.reference = 'MDCG-0005';
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv WHERE cv.cap_id = v_cap_id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  INSERT INTO public.payment_attempts (reference, checkout_payload, amount_in_cents, currency, status)
  VALUES (
    v_reference,
    jsonb_build_object(
      'recipient_name', 'Cliente Prueba', 'shipping_department', 'Antioquia', 'shipping_city', 'Medellín',
      'shipping_address', 'Calle falsa 123', 'shipping_neighborhood', 'El Poblado', 'shipping_phone', '3001234567',
      'customer_name', 'Cliente Prueba', 'customer_email', 'verificacion-orderitems-expirada@example.com',
      'customer_document', '123456789', 'customer_phone', '3001234567',
      'subtotal', 49900, 'discount', 0, 'newsletter_discount', 0, 'shipping_cost', 0,
      'total', 'no-es-un-numero',
      'items', jsonb_build_array(jsonb_build_object(
        'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
        'quantity', 1, 'unit_price', 49900, 'product_name', 'Gorra negra 1', 'image_url', 'https://example.com/y.webp'
      ))
    ),
    4990000, 'COP', 'pending'
  )
  RETURNING id INTO v_attempt_id;

  -- expires_at ya vencido: simula "el reintento llegó después del TTL".
  INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
  VALUES (v_attempt_id, 'active', NOW() - INTERVAL '1 minute')
  RETURNING id INTO v_reservation_id;

  INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity)
  VALUES (v_reservation_id, 'cap', v_cap_variant_id, 1);

  UPDATE public.cap_variant_stock SET reserved = 1 WHERE variant_id = v_cap_variant_id;

  -- Primer APPROVED: falla igual que en TEST 4 (total inválido) — la
  -- reserva queda 'active' pero ya vencida.
  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-orderitems-expirada', 'APPROVED', 4990000, 'COP', '{}'::jsonb);
  ASSERT v_order_id IS NULL AND v_attempt_status = 'error', 'TEST 5: primer intento debía fallar igual que TEST 4';

  -- Se corrige la causa, pero el reintento llega después del TTL.
  UPDATE public.payment_attempts
  SET checkout_payload = jsonb_set(checkout_payload, '{total}', '49900'::jsonb)
  WHERE id = v_attempt_id;

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-orderitems-expirada', 'APPROVED', 4990000, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NULL, 'TEST 5: el reintento con reserva vencida NUNCA debe crear un pedido';
  ASSERT v_attempt_status = 'stock_conflict', 'TEST 5: attempt_status = stock_conflict';
  ASSERT (SELECT status FROM public.stock_reservations WHERE id = v_reservation_id) = 'expired', 'TEST 5: reservation = expired (self-heal)';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'TEST 5: reserved = 0';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5, 'TEST 5: on_hand = 5 (nunca se toca)';
  RAISE NOTICE 'TEST 5 (RESERVA EXPIRADA) OK -> stock_conflict, sin pedido, reservation=expired, reserved=0, on_hand=5';
END $$;

ROLLBACK;
