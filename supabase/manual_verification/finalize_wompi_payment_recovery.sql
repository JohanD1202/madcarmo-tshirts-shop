-- ============================================================
-- Verificación manual — finalize_wompi_payment_attempt: recuperación
-- idempotente tras un fallo interno (corrección urgente, sección 2)
-- ============================================================
-- Mismo criterio que los demás scripts de manual_verification: NO es una
-- migración, pégalo en el SQL Editor de Supabase DESPUÉS de aplicar
-- 20260910000000_finalize_wompi_payment_diagnostics.sql y
-- 20260911000000_finalize_wompi_payment_idempotent_recovery.sql.
--
-- Necesitas al menos una gorra con su variante (cap_variants) — todo
-- producto de prueba, según la especificación. Reemplaza nada: los
-- bloques resuelven la variante real automáticamente (ORDER BY id LIMIT 1,
-- igual que cap_stock_phase4.sql).
-- ============================================================

-- ============================================================
-- BLOQUE 10 — Sección 5 de la especificación: SOLO GORRA, prueba
-- determinística exacta (stock inicial 5, cantidad 1) + idempotencia
-- (dos APPROVED seguidos).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_cap_id         UUID;
  v_cap_name       TEXT;
  v_cap_price      NUMERIC;
  v_attempt_id     UUID;
  v_reference      TEXT;
  v_amount         BIGINT;
  v_order_id       UUID;
  v_order_id_2     UUID;
  v_attempt_status TEXT;
  v_count          INT;
BEGIN
  SELECT cv.id, cv.cap_id, c.name, c.price
  INTO v_cap_variant_id, v_cap_id, v_cap_name, v_cap_price
  FROM public.cap_variants cv JOIN public.cap c ON c.id = cv.cap_id
  ORDER BY cv.id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  -- ---- Preparar/reservar ----
  SELECT attempt_id, reference, amount_in_cents INTO v_attempt_id, v_reference, v_amount
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-recovery-solo-gorra@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
      'quantity', 1, 'unit_price', v_cap_price, 'product_name', v_cap_name, 'image_url', 'https://example.com/y.webp'
    ))
  );

  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5, 'Reservar NO debe tocar on_hand';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 1, 'Después de reservar: reserved = 1';
  RAISE NOTICE 'OK: después de reservar -> on_hand=5, reserved=1';

  -- ---- APPROVED exitoso ----
  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-recovery-1', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NOT NULL AND v_attempt_status = 'approved', 'APPROVED debía crear el pedido';

  SELECT COUNT(*) INTO v_count FROM public.orders WHERE id = v_order_id;
  ASSERT v_count = 1, 'orders = 1 nuevo pedido';
  SELECT COUNT(*) INTO v_count FROM public.order_items WHERE order_id = v_order_id;
  ASSERT v_count = 1, 'order_items = 1';
  ASSERT (SELECT status FROM public.payment WHERE order_id = v_order_id) = 'approved', 'payment = approved';
  ASSERT (SELECT status FROM public.stock_reservations WHERE payment_attempt_id = v_attempt_id) = 'consumed', 'stock_reservations = consumed';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'on_hand: 5 -> 4';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'reserved vuelve a 0';
  SELECT COUNT(*) INTO v_count FROM public.inventory_movements WHERE order_id = v_order_id;
  ASSERT v_count = 1, 'inventory_movements = 1';
  ASSERT EXISTS (
    SELECT 1 FROM public.inventory_movements
    WHERE order_id = v_order_id AND quantity_delta = -1 AND product_type = 'cap'
  ), 'quantity_delta=-1, product_type=cap';
  RAISE NOTICE 'OK: después de APPROVED -> orders=1, order_items=1, payment=approved, reservation=consumed, on_hand=4, reserved=0, inventory_movements=1 (delta=-1, cap)';

  -- ---- Idempotencia: el mismo APPROVED dos veces ----
  SELECT order_id INTO v_order_id_2
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-recovery-1', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  ASSERT v_order_id_2 = v_order_id, 'El segundo APPROVED debe devolver el MISMO order_id, no crear otro';

  SELECT COUNT(*) INTO v_count FROM public.orders WHERE customer_email = 'verificacion-recovery-solo-gorra@example.com';
  ASSERT v_count = 1, '1 solo order';
  SELECT COUNT(*) INTO v_count FROM public.payment WHERE order_id = v_order_id;
  ASSERT v_count = 1, '1 solo payment';
  SELECT COUNT(*) INTO v_count FROM public.order_items WHERE order_id = v_order_id;
  ASSERT v_count = 1, '1 solo order_item';
  SELECT COUNT(*) INTO v_count FROM public.inventory_movements WHERE order_id = v_order_id;
  ASSERT v_count = 1, '1 solo inventory_movement';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'on_hand sigue en 4 (no se descontó de nuevo)';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'reserved sigue en 0';
  RAISE NOTICE 'OK: idempotencia -> segundo APPROVED no duplica order/payment/order_item/inventory_movement, stock intacto';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 11 — Sección 6 de la especificación: fallo simulado dentro del
-- bloque de creación del pedido + reintento.
-- ============================================================
-- Cómo se simula el fallo sin modificar la función: se salta
-- prepare_wompi_payment y se inserta un payment_attempts +
-- stock_reservations/stock_reservation_items A MANO, con un
-- checkout_payload cuyo 'total' es un texto no numérico
-- ('no-es-un-numero'). finalize_wompi_payment_attempt llega hasta
-- `(v_attempt.checkout_payload->>'total')::NUMERIC` dentro del INSERT de
-- orders y ahí revienta con un error real de Postgres (22P02,
-- invalid_text_representation) — un fallo interno genuino, no un
-- stock_conflict (la reserva sigue 'active' en todo momento hasta que la
-- función decida qué hacer con ella).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_cap_id         UUID;
  v_attempt_id     UUID;
  v_reservation_id UUID;
  v_reference      TEXT := 'PAY-verificacion-recovery-fallo';
  v_order_id       UUID;
  v_attempt_status TEXT;
  v_last_error     TEXT;
  v_count          INT;
BEGIN
  SELECT cv.id, cv.cap_id INTO v_cap_variant_id, v_cap_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  -- payment_attempts con checkout_payload deliberadamente inválido
  -- ('total' no numérico) — simula "algo interno falla creando el pedido"
  -- de forma 100% determinística y reproducible.
  INSERT INTO public.payment_attempts (reference, checkout_payload, amount_in_cents, currency, status)
  VALUES (
    v_reference,
    jsonb_build_object(
      'recipient_name', 'Cliente Prueba', 'shipping_department', 'Antioquia', 'shipping_city', 'Medellín',
      'shipping_address', 'Calle falsa 123', 'shipping_neighborhood', 'El Poblado', 'shipping_phone', '3001234567',
      'customer_name', 'Cliente Prueba', 'customer_email', 'verificacion-recovery-fallo@example.com',
      'customer_document', '123456789', 'customer_phone', '3001234567',
      'subtotal', 30000, 'discount', 0, 'newsletter_discount', 0, 'shipping_cost', 0,
      'total', 'no-es-un-numero',
      'items', jsonb_build_array(jsonb_build_object(
        'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
        'quantity', 1, 'unit_price', 30000, 'product_name', 'Gorra prueba', 'image_url', 'https://example.com/y.webp'
      ))
    ),
    3000000, 'COP', 'pending'
  )
  RETURNING id INTO v_attempt_id;

  INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
  VALUES (v_attempt_id, 'active', NOW() + INTERVAL '15 minutes')
  RETURNING id INTO v_reservation_id;

  INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity)
  VALUES (v_reservation_id, 'cap', v_cap_variant_id, 1);

  UPDATE public.cap_variant_stock SET reserved = 1 WHERE variant_id = v_cap_variant_id;

  -- ---- Primer intento: APPROVED, pero el 'total' inválido revienta
  -- dentro del INSERT de orders ----
  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-recovery-fallo', 'APPROVED', 3000000, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NULL, 'El primer intento (fallo interno) NO debía crear ningún pedido';
  ASSERT v_attempt_status = 'error', 'attempt_status debía quedar en error';

  SELECT COUNT(*) INTO v_count FROM public.orders WHERE customer_email = 'verificacion-recovery-fallo@example.com';
  ASSERT v_count = 0, 'No debe existir ningún order parcial';
  SELECT COUNT(*) INTO v_count FROM public.payment p JOIN public.orders o ON o.id = p.order_id WHERE o.customer_email = 'verificacion-recovery-fallo@example.com';
  ASSERT v_count = 0, 'No debe existir ningún payment parcial';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5, 'on_hand NO debe descontarse tras un fallo interno';

  SELECT last_error INTO v_last_error FROM public.payment_attempts WHERE id = v_attempt_id;
  ASSERT v_last_error IS NOT NULL, 'last_error debe estar poblado';
  ASSERT v_last_error LIKE '[22P02]%', format('last_error debía traer el SQLSTATE real (22P02), llegó: %', v_last_error);
  RAISE NOTICE 'OK: fallo interno -> sin order/payment parciales, on_hand intacto, last_error = %', v_last_error;

  -- ---- La reserva sigue ACTIVA (Defecto 3 corregido): no se liberó ----
  ASSERT (SELECT status FROM public.stock_reservations WHERE id = v_reservation_id) = 'active',
    'La reserva debe seguir active tras un fallo interno (para permitir un reintento seguro), NO released';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 1,
    'reserved debe seguir en 1 (la reserva sigue viva, protegiendo el stock durante el reintento)';
  RAISE NOTICE 'OK: la reserva sigue active (reserved=1) tras el fallo -> un reintento puede recuperarse de verdad';

  -- ---- Reintento SEGURO: se corrige la causa (total inválido) y se
  -- reintenta el MISMO APPROVED. Como la reserva sigue active y dentro de
  -- su TTL, el reintento debe completar el pedido de verdad. ----
  UPDATE public.payment_attempts
  SET checkout_payload = jsonb_set(checkout_payload, '{total}', '30000'::jsonb)
  WHERE id = v_attempt_id;

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-recovery-fallo', 'APPROVED', 3000000, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NOT NULL, 'El reintento (causa ya corregida, reserva todavía válida) SÍ debía crear el pedido';
  ASSERT v_attempt_status = 'approved', 'attempt_status debía quedar approved en el reintento';

  SELECT COUNT(*) INTO v_count FROM public.orders WHERE id = v_order_id;
  ASSERT v_count = 1, 'El reintento crea exactamente 1 pedido';
  ASSERT (SELECT status FROM public.stock_reservations WHERE id = v_reservation_id) = 'consumed', 'La reserva original queda consumed (misma reserva, no una nueva)';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'on_hand: 5 -> 4 (recién ahora, en el reintento)';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'reserved vuelve a 0';
  SELECT COUNT(*) INTO v_count FROM public.inventory_movements WHERE order_id = v_order_id;
  ASSERT v_count = 1, 'Exactamente 1 inventory_movement (no 2: el primer intento fallido no generó ninguno)';
  RAISE NOTICE 'OK: reintento seguro -> pedido creado con la MISMA reserva, on_hand descontado una sola vez, 1 solo inventory_movement';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 12 — Sección 6, segunda mitad: si la reserva YA NO es válida
-- (expiró) para cuando se reintenta, el reintento debe caer en
-- stock_conflict — NUNCA crear un pedido con una reserva vencida.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_cap_id         UUID;
  v_attempt_id     UUID;
  v_reservation_id UUID;
  v_reference      TEXT := 'PAY-verificacion-recovery-expirada';
  v_order_id       UUID;
  v_attempt_status TEXT;
BEGIN
  SELECT cv.id, cv.cap_id INTO v_cap_variant_id, v_cap_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  INSERT INTO public.payment_attempts (reference, checkout_payload, amount_in_cents, currency, status)
  VALUES (
    v_reference,
    jsonb_build_object(
      'recipient_name', 'Cliente Prueba', 'shipping_department', 'Antioquia', 'shipping_city', 'Medellín',
      'shipping_address', 'Calle falsa 123', 'shipping_neighborhood', 'El Poblado', 'shipping_phone', '3001234567',
      'customer_name', 'Cliente Prueba', 'customer_email', 'verificacion-recovery-expirada@example.com',
      'customer_document', '123456789', 'customer_phone', '3001234567',
      'subtotal', 30000, 'discount', 0, 'newsletter_discount', 0, 'shipping_cost', 0,
      'total', 'no-es-un-numero',
      'items', jsonb_build_array(jsonb_build_object(
        'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
        'quantity', 1, 'unit_price', 30000, 'product_name', 'Gorra prueba', 'image_url', 'https://example.com/y.webp'
      ))
    ),
    3000000, 'COP', 'pending'
  )
  RETURNING id INTO v_attempt_id;

  -- expires_at ya vencido desde el momento en que se crea: simula "el
  -- reintento llegó demasiado tarde, después del TTL".
  INSERT INTO public.stock_reservations (payment_attempt_id, status, expires_at)
  VALUES (v_attempt_id, 'active', NOW() - INTERVAL '1 minute')
  RETURNING id INTO v_reservation_id;

  INSERT INTO public.stock_reservation_items (reservation_id, product_type, variant_id, quantity)
  VALUES (v_reservation_id, 'cap', v_cap_variant_id, 1);

  UPDATE public.cap_variant_stock SET reserved = 1 WHERE variant_id = v_cap_variant_id;

  -- Primer intento: falla igual que en el Bloque 11 (total inválido) —
  -- la reserva queda 'active' pero YA vencida (expires_at en el pasado).
  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-recovery-expirada', 'APPROVED', 3000000, 'COP', '{}'::jsonb);
  ASSERT v_order_id IS NULL AND v_attempt_status = 'error', 'Primer intento debía fallar igual que en el Bloque 11';

  -- Se corrige la causa, pero el reintento llega después del TTL: el
  -- self-heal de expires_at debe expirar la reserva ANTES de llegar al
  -- bloque de creación del pedido -> stock_conflict, NUNCA un pedido.
  UPDATE public.payment_attempts
  SET checkout_payload = jsonb_set(checkout_payload, '{total}', '30000'::jsonb)
  WHERE id = v_attempt_id;

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-recovery-expirada', 'APPROVED', 3000000, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NULL, 'Reintento con reserva ya vencida NUNCA debe crear un pedido';
  ASSERT v_attempt_status = 'stock_conflict', 'attempt_status debía quedar en stock_conflict (no error, no approved)';
  ASSERT (SELECT status FROM public.stock_reservations WHERE id = v_reservation_id) = 'expired', 'La reserva queda expired (self-heal)';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5, 'on_hand nunca se toca en stock_conflict';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'reserved se libera al expirar';
  RAISE NOTICE 'OK: reintento tras vencido el TTL -> stock_conflict, sin pedido, reserva expired, stock consistente';
END $$;

ROLLBACK;
