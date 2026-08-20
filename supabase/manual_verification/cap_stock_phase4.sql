-- ============================================================
-- Verificación manual — Stock de gorras (Fase 4A)
-- ============================================================
-- Mismo criterio que los scripts de Fase 1/2/3: NO es una migración,
-- pégalo en el SQL Editor de Supabase después de aplicar las 5
-- migraciones de 20260909*. No hay pgTAP ni Supabase local en este repo —
-- vitest solo cubre wrappers TypeScript, nunca el comportamiento real de
-- Postgres (atomicidad, locks, triggers, concurrencia real).
--
-- PASO 0 — antes de correr los bloques que simulan sesión de admin
-- (Bloque 1 y Bloque 9): obtén un UUID real de un admin.
--   SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1;
-- Reemplaza '<ADMIN_UUID>' antes de correr esos bloques.
--
-- Necesitas al menos una camiseta con variantes y al menos una gorra con
-- su variante (todo producto de prueba, según la especificación — no se
-- preserva ningún dato real).
-- ============================================================

-- ============================================================
-- BLOQUE 1 — Admin: inicializar, aumentar, disminuir stock de gorra
-- (copia exacta del Bloque 1 de stock_admin_phase2.sql, para
-- cap_variant_stock).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
BEGIN
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;
  IF v_cap_variant_id IS NULL THEN
    RAISE EXCEPTION 'No hay ninguna cap_variants en la base — crea al menos una gorra antes de correr esta verificación';
  END IF;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
END $$;

SELECT set_config('request.jwt.claim.sub', '<ADMIN_UUID>', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', '<ADMIN_UUID>', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_result         RECORD;
  v_movement_type  TEXT;
  v_movement_delta INT;
BEGIN
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  -- Inicializar
  SELECT * INTO v_result FROM public.admin_set_cap_variant_stock(v_cap_variant_id, 8, 'Carga inicial');
  ASSERT v_result.on_hand = 8 AND v_result.reserved = 0, 'Inicializar debía dejar on_hand=8 reserved=0';
  SELECT movement_type, quantity_delta INTO v_movement_type, v_movement_delta FROM public.inventory_movements WHERE id = v_result.movement_id;
  ASSERT v_movement_type = 'restock' AND v_movement_delta = 8, 'Inicializar debía registrar restock +8';
  RAISE NOTICE 'OK 1: inicializar gorra no gestionada -> on_hand=8, movimiento restock +8';

  -- Aumentar
  SELECT * INTO v_result FROM public.admin_set_cap_variant_stock(v_cap_variant_id, 12, 'Reposición');
  ASSERT v_result.on_hand = 12, 'Aumentar debía dejar on_hand=12';
  RAISE NOTICE 'OK 2: aumentar stock de gorra -> on_hand=12';

  -- Disminuir
  SELECT * INTO v_result FROM public.admin_set_cap_variant_stock(v_cap_variant_id, 9, 'Corrección de inventario');
  ASSERT v_result.on_hand = 9, 'Disminuir debía dejar on_hand=9';
  SELECT movement_type, quantity_delta INTO v_movement_type, v_movement_delta FROM public.inventory_movements WHERE id = v_result.movement_id;
  ASSERT v_movement_type = 'adjustment' AND v_movement_delta = -3, 'Disminuir (12 -> 9) debía registrar adjustment -3';
  RAISE NOTICE 'OK 3: disminuir stock de gorra -> on_hand=9, movimiento adjustment -3';

  -- Reingresar el mismo valor: sin movimiento nuevo
  SELECT * INTO v_result FROM public.admin_set_cap_variant_stock(v_cap_variant_id, 9, NULL);
  ASSERT v_result.movement_id IS NULL, 'Reingresar el mismo on_hand no debía generar movimiento';
  RAISE NOTICE 'OK 4: reingresar el mismo stock no duplica movimientos';

  RAISE NOTICE '--- Gorra % queda con on_hand=9 reserved=0 para el resto del script ---', v_cap_variant_id;
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 2 — reserve_cap_variant_stock: reserva atómica, todo o nada.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_ok             BOOLEAN;
BEGIN
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  v_ok := public.reserve_cap_variant_stock(v_cap_variant_id, 2);
  ASSERT v_ok = TRUE, 'Reservar 2 de 5 disponibles debía tener éxito';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 2, 'reserved debía quedar en 2';

  v_ok := public.reserve_cap_variant_stock(v_cap_variant_id, 10);
  ASSERT v_ok = FALSE, 'Reservar 10 con solo 3 disponibles debía fallar';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 2, 'Un intento fallido no debe alterar reserved';
  RAISE NOTICE 'OK: reserve_cap_variant_stock atómica (éxito y fallo) verificada';

  -- Variante no gestionada (sin fila) = ilimitada.
  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  v_ok := public.reserve_cap_variant_stock(v_cap_variant_id, 999);
  ASSERT v_ok = TRUE, 'Variante de gorra sin fila de stock debe tratarse como ilimitada';
  ASSERT NOT EXISTS (SELECT 1 FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id), 'No debe crearse una fila de stock implícitamente';
  RAISE NOTICE 'OK: gorra no gestionada -> reserva ilimitada, sin crear fila';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 3 — CRÍTICO: carrito mixto camiseta+gorra, la gorra sin stock.
-- Ninguna reserva debe quedar activa (ni la de la camiseta que sí tenía
-- stock) — atomicidad completa de prepare_wompi_payment.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_tshirt_variant_id UUID;
  v_tshirt_id         UUID;
  v_tshirt_name       TEXT;
  v_tshirt_price      NUMERIC;
  v_cap_variant_id    UUID;
  v_cap_id            UUID;
  v_cap_name          TEXT;
  v_cap_price         NUMERIC;
  v_attempt_id        UUID;
  v_reference         TEXT;
BEGIN
  SELECT tv.id, tv.tshirt_id, t.name, t.price
  INTO v_tshirt_variant_id, v_tshirt_id, v_tshirt_name, v_tshirt_price
  FROM public.tshirt_variants tv JOIN public.tshirt t ON t.id = tv.tshirt_id
  ORDER BY tv.id LIMIT 1;

  SELECT cv.id, cv.cap_id, c.name, c.price
  INTO v_cap_variant_id, v_cap_id, v_cap_name, v_cap_price
  FROM public.cap_variants cv JOIN public.cap c ON c.id = cv.cap_id
  ORDER BY cv.id LIMIT 1;

  -- La camiseta SÍ tiene stock; la gorra NO (0 disponibles).
  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_tshirt_variant_id, 10, 0);
  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 1, 1); -- 0 disponibles

  BEGIN
    SELECT attempt_id, reference INTO v_attempt_id, v_reference
    FROM public.prepare_wompi_payment(
      'Cliente Prueba', 'CC', '123456789',
      'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
      'Cliente Prueba', 'verificacion-fase4a-mixto@example.com', '123456789', '3001234567',
      jsonb_build_array(
        jsonb_build_object(
          'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
          'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', v_tshirt_name,
          'image_url', 'https://example.com/x.webp'
        ),
        jsonb_build_object(
          'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
          'quantity', 1, 'unit_price', v_cap_price, 'product_name', v_cap_name,
          'image_url', 'https://example.com/y.webp'
        )
      )
    );
    RAISE EXCEPTION 'Debía fallar: la gorra no tiene stock disponible';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE ('No hay suficiente stock disponible para "' || v_cap_name || '"%') THEN
      RAISE NOTICE 'OK: prepare_wompi_payment rechazado correctamente por la gorra sin stock (%)', SQLERRM;
    ELSE
      RAISE;
    END IF;
  END;

  -- LA PARTE CRÍTICA: la reserva de la camiseta (que sí tenía stock y se
  -- reservó ANTES, en el mismo loop, que la gorra fallara) debe haberse
  -- revertido junto con todo lo demás — Postgres deshace la transacción
  -- completa al hacer RAISE EXCEPTION.
  ASSERT (SELECT reserved FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 0,
    'CRÍTICO: la reserva de la camiseta NO debía quedar activa si la gorra del mismo carrito falló';
  -- v_attempt_id nunca se asignó (el SELECT ... INTO ... FROM
  -- prepare_wompi_payment(...) jamás completó, porque la excepción ocurre
  -- DENTRO de la función): confirmar que no quedó NINGÚN payment_attempt
  -- de este intento ya es, por sí solo, la prueba de que tampoco pudo
  -- quedar ninguna stock_reservations — esa tabla solo se puebla DESPUÉS
  -- del INSERT a payment_attempts en el cuerpo de la función (ver
  -- 20260909020000_checkout_cap_stock_integration.sql), así que si el
  -- primero nunca se creó, el segundo tampoco pudo existir.
  ASSERT NOT EXISTS (
    SELECT 1 FROM public.payment_attempts WHERE checkout_payload->>'customer_email' = 'verificacion-fase4a-mixto@example.com'
  ), 'No debía quedar ningún payment_attempt de este intento fallido';

  RAISE NOTICE 'OK CRÍTICO: carrito mixto camiseta+gorra — la gorra sin stock revirtió TAMBIÉN la reserva de la camiseta. Atomicidad completa verificada.';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 4 — Camino feliz mixto: reserva de ambos + APPROVED + consumo
-- correcto de los dos tipos (escenarios C/H/I de la especificación).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_tshirt_variant_id UUID;
  v_tshirt_id         UUID;
  v_tshirt_name       TEXT;
  v_tshirt_price      NUMERIC;
  v_cap_variant_id    UUID;
  v_cap_id            UUID;
  v_cap_name          TEXT;
  v_cap_price         NUMERIC;
  v_attempt_id        UUID;
  v_reference         TEXT;
  v_amount            BIGINT;
  v_order_id          UUID;
  v_attempt_status    TEXT;
  v_item_count        INT;
  v_movement_count    INT;
BEGIN
  SELECT tv.id, tv.tshirt_id, t.name, t.price
  INTO v_tshirt_variant_id, v_tshirt_id, v_tshirt_name, v_tshirt_price
  FROM public.tshirt_variants tv JOIN public.tshirt t ON t.id = tv.tshirt_id
  ORDER BY tv.id LIMIT 1;

  SELECT cv.id, cv.cap_id, c.name, c.price
  INTO v_cap_variant_id, v_cap_id, v_cap_name, v_cap_price
  FROM public.cap_variants cv JOIN public.cap c ON c.id = cv.cap_id
  ORDER BY cv.id LIMIT 1;

  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_tshirt_variant_id, 10, 0);
  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 10, 0);

  SELECT attempt_id, reference, amount_in_cents INTO v_attempt_id, v_reference, v_amount
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789',
    'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase4a-feliz@example.com', '123456789', '3001234567',
    jsonb_build_array(
      jsonb_build_object(
        'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
        'quantity', 2, 'unit_price', v_tshirt_price, 'product_name', v_tshirt_name,
        'image_url', 'https://example.com/x.webp'
      ),
      jsonb_build_object(
        'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
        'quantity', 1, 'unit_price', v_cap_price, 'product_name', v_cap_name,
        'image_url', 'https://example.com/y.webp'
      )
    )
  );

  ASSERT (SELECT reserved FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 2, 'Camiseta debía reservar 2';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 1, 'Gorra debía reservar 1';

  SELECT COUNT(DISTINCT product_type) INTO v_item_count
  FROM public.stock_reservation_items sri JOIN public.stock_reservations sr ON sr.id = sri.reservation_id
  WHERE sr.payment_attempt_id = v_attempt_id;
  ASSERT v_item_count = 2, 'La reserva debía tener líneas de ambos product_type (tshirt y cap)';
  RAISE NOTICE 'OK: reserva mixta creada -> camiseta reserved=2, gorra reserved=1, una sola stock_reservations con ambos tipos';

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-fase4a-1', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NOT NULL AND v_attempt_status = 'approved', 'APPROVED con ambos tipos disponibles debía crear el pedido';

  SELECT COUNT(*) INTO v_item_count FROM public.order_items WHERE order_id = v_order_id;
  ASSERT v_item_count = 2, 'El pedido debía tener 2 order_items (camiseta + gorra)';
  ASSERT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_order_id AND product_type = 'tshirt'), 'Debía existir la línea de camiseta';
  ASSERT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_order_id AND product_type = 'cap'), 'Debía existir la línea de gorra';

  ASSERT (SELECT on_hand FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 8, 'Camiseta: on_hand 10 -> 8 (vendidas 2)';
  ASSERT (SELECT reserved FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 0, 'Camiseta: reserved vuelve a 0 tras consumir';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 9, 'Gorra: on_hand 10 -> 9 (vendida 1)';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'Gorra: reserved vuelve a 0 tras consumir';

  SELECT COUNT(*) INTO v_movement_count FROM public.inventory_movements WHERE order_id = v_order_id AND movement_type = 'sale';
  ASSERT v_movement_count = 2, 'Debían registrarse 2 movimientos sale (uno por tipo de producto)';
  ASSERT EXISTS (SELECT 1 FROM public.inventory_movements WHERE order_id = v_order_id AND product_type = 'cap' AND quantity_delta = -1), 'Movimiento sale de la gorra: quantity_delta=-1';
  RAISE NOTICE 'OK: APPROVED consumió correctamente ambos tipos -> pedido con 2 items, stock descontado, 2 movimientos sale (tshirt y cap)';

  -- Idempotencia: reintento del mismo APPROVED no debe duplicar nada.
  SELECT order_id INTO v_order_id FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-fase4a-1', 'APPROVED', v_amount, 'COP', '{}'::jsonb);
  SELECT COUNT(*) INTO v_movement_count FROM public.inventory_movements WHERE order_id = v_order_id AND movement_type = 'sale';
  ASSERT v_movement_count = 2, 'Un webhook APPROVED duplicado NO debe generar movimientos ni pedidos nuevos';
  RAISE NOTICE 'OK: webhook APPROVED duplicado es idempotente para el carrito mixto';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 4B — Corrección urgente, escenario F: pago de SOLO una gorra
-- (sin camiseta en el carrito) queda APPROVED. Cubre exactamente el
-- checklist de la especificación: payment_attempt queda approved,
-- stock_reservation se consume, cap_variant_stock.on_hand disminuye,
-- reserved vuelve a 0, se crea el pedido, order_items tiene
-- product_type='cap', inventory_movements tiene movement_type='sale' con
-- quantity_delta correcto, y payment_attempts.order_id queda asociado.
-- (Bloque 4 arriba ya prueba lo mismo pero con carrito MIXTO — este
-- bloque aísla el caso "solo gorra" pedido explícitamente).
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
  v_attempt_status TEXT;
  v_item_count     INT;
BEGIN
  SELECT cv.id, cv.cap_id, c.name, c.price
  INTO v_cap_variant_id, v_cap_id, v_cap_name, v_cap_price
  FROM public.cap_variants cv JOIN public.cap c ON c.id = cv.cap_id
  ORDER BY cv.id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 4, 0);

  SELECT attempt_id, reference, amount_in_cents INTO v_attempt_id, v_reference, v_amount
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase4a-solo-gorra@example.com', '123456789', '3001234567',
    jsonb_build_array(
      jsonb_build_object(
        'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
        'quantity', 2, 'unit_price', v_cap_price, 'product_name', v_cap_name,
        'image_url', 'https://example.com/y.webp'
      )
    )
  );

  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 2, 'Gorra debía reservar 2';

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-fase4a-solo-gorra', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NOT NULL, 'APPROVED de un carrito solo-gorra debía crear el pedido (order_id no nulo)';
  ASSERT v_attempt_status = 'approved', 'attempt_status debía quedar en approved';

  ASSERT (SELECT status FROM public.payment_attempts WHERE id = v_attempt_id) = 'approved', 'payment_attempts.status debía quedar approved';
  ASSERT (SELECT order_id FROM public.payment_attempts WHERE id = v_attempt_id) = v_order_id, 'payment_attempts.order_id debía quedar asociado al pedido creado';

  SELECT COUNT(*) INTO v_item_count FROM public.order_items WHERE order_id = v_order_id;
  ASSERT v_item_count = 1, 'El pedido debía tener exactamente 1 order_item (la gorra)';
  ASSERT EXISTS (SELECT 1 FROM public.order_items WHERE order_id = v_order_id AND product_type = 'cap' AND quantity = 2), 'order_items debía tener product_type=cap y quantity=2';

  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 2, 'Gorra: on_hand 4 -> 2 (vendidas 2)';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'Gorra: reserved vuelve a 0 tras consumir';

  ASSERT EXISTS (
    SELECT 1 FROM public.inventory_movements
    WHERE order_id = v_order_id AND product_type = 'cap' AND movement_type = 'sale' AND quantity_delta = -2
  ), 'Debía existir un movimiento sale de la gorra con quantity_delta=-2';

  RAISE NOTICE 'OK (escenario F): pago de solo gorra APPROVED -> payment_attempt approved+order_id asociado, pedido con order_items product_type=cap, on_hand descontado, reserved=0, movimiento sale con quantity_delta correcto';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 5 — DECLINED libera ambas reservas (camiseta y gorra) sin tocar
-- on_hand.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_tshirt_variant_id UUID;
  v_tshirt_id         UUID;
  v_cap_variant_id    UUID;
  v_cap_id            UUID;
  v_attempt_id        UUID;
  v_reference         TEXT;
BEGIN
  SELECT tv.id, tv.tshirt_id INTO v_tshirt_variant_id, v_tshirt_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;
  SELECT cv.id, cv.cap_id INTO v_cap_variant_id, v_cap_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_tshirt_variant_id, 5, 0);
  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  SELECT attempt_id, reference INTO v_attempt_id, v_reference
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase4a-declined@example.com', '123456789', '3001234567',
    jsonb_build_array(
      jsonb_build_object('variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt', 'quantity', 1, 'unit_price', 50000, 'product_name', 'x', 'image_url', 'https://example.com/x.webp'),
      jsonb_build_object('variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap', 'quantity', 1, 'unit_price', 30000, 'product_name', 'y', 'image_url', 'https://example.com/y.webp')
    )
  );

  ASSERT (SELECT reserved FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 1, 'Camiseta reservada';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 1, 'Gorra reservada';

  PERFORM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-fase4a-2', 'DECLINED', 0, 'COP', '{}'::jsonb);

  ASSERT (SELECT reserved FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 0, 'DECLINED debía liberar la reserva de la camiseta';
  ASSERT (SELECT on_hand FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id) = 5, 'DECLINED no debe tocar on_hand de la camiseta';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'DECLINED debía liberar la reserva de la gorra';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5, 'DECLINED no debe tocar on_hand de la gorra';

  RAISE NOTICE 'OK: DECLINED liberó ambas reservas (camiseta y gorra) sin afectar on_hand';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 5B — Corrección urgente, escenario H: pago de SOLO una gorra
-- queda DECLINED. Cubre el checklist exacto de la especificación: la
-- reserva se libera, on_hand NO cambia, y NO se crea pedido (order_id
-- nulo tanto en el resultado como en payment_attempts).
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_cap_id         UUID;
  v_attempt_id     UUID;
  v_reference      TEXT;
  v_order_id       UUID;
  v_attempt_status TEXT;
BEGIN
  SELECT cv.id, cv.cap_id INTO v_cap_variant_id, v_cap_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 3, 0);

  SELECT attempt_id, reference INTO v_attempt_id, v_reference
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase4a-solo-gorra-declined@example.com', '123456789', '3001234567',
    jsonb_build_array(
      jsonb_build_object('variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap', 'quantity', 1, 'unit_price', 30000, 'product_name', 'y', 'image_url', 'https://example.com/y.webp')
    )
  );

  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 1, 'Gorra reservada';

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-fase4a-solo-gorra-declined', 'DECLINED', 0, 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NULL, 'DECLINED no debía crear pedido (order_id nulo en el resultado)';
  ASSERT v_attempt_status = 'declined', 'attempt_status debía quedar declined';
  ASSERT (SELECT order_id FROM public.payment_attempts WHERE id = v_attempt_id) IS NULL, 'payment_attempts.order_id debía seguir nulo';

  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'DECLINED debía liberar la reserva de la gorra';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 3, 'DECLINED no debe tocar on_hand de la gorra';

  RAISE NOTICE 'OK (escenario H): pago de solo gorra DECLINED -> reserva liberada, on_hand intacto, ningún pedido creado';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 6 — Expiración de una reserva de gorra + self-healing dentro de
-- finalize_wompi_payment_attempt.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
  v_cap_id         UUID;
  v_attempt_id     UUID;
  v_reference      TEXT;
  v_status         TEXT;
  v_order_id       UUID;
BEGIN
  SELECT cv.id, cv.cap_id INTO v_cap_variant_id, v_cap_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 4, 0);

  SELECT attempt_id, reference INTO v_attempt_id, v_reference
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase4a-expira@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object('variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap', 'quantity', 1, 'unit_price', 30000, 'product_name', 'y', 'image_url', 'https://example.com/y.webp'))
  );

  UPDATE public.stock_reservations SET expires_at = NOW() - INTERVAL '1 hour' WHERE payment_attempt_id = v_attempt_id;

  -- Camino A: release_expired_stock_reservations la expira explícitamente.
  PERFORM public.release_expired_stock_reservations();
  SELECT status INTO v_status FROM public.stock_reservations WHERE payment_attempt_id = v_attempt_id;
  ASSERT v_status = 'expired', 'La reserva de gorra debía quedar expired';
  ASSERT (SELECT reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 0, 'Expirar debía liberar reserved';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'Expirar no debe tocar on_hand';
  RAISE NOTICE 'OK: release_expired_stock_reservations expiró la reserva de gorra correctamente';

  -- Camino B (sección 6 de la especificación): Wompi aprueba DESPUÉS de
  -- expirada -> NO pedido, NO consumo, stock_conflict.
  SELECT order_id, attempt_status INTO v_order_id, v_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-fase4a-3', 'APPROVED', (SELECT amount_in_cents FROM public.payment_attempts WHERE id = v_attempt_id), 'COP', '{}'::jsonb);

  ASSERT v_order_id IS NULL AND v_status = 'stock_conflict', 'APPROVED tardío sobre reserva de gorra expirada debía resultar en stock_conflict';
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 4, 'APPROVED tardío no debía descontar stock de la gorra';
  RAISE NOTICE 'OK: APPROVED tardío sobre gorra expirada -> stock_conflict, sin pedido, sin descuento (idéntico al comportamiento ya probado para camisetas en Fase 1)';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 7 — Autorización: admin puede escribir cap_variant_stock, un
-- usuario no-admin es rechazado server-side.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_cap_variant_id UUID;
BEGIN
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;
  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);
END $$;

SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_cap_variant_id UUID;
BEGIN
  -- cap_variants es públicamente legible, igual que tshirt_variants.
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;

  BEGIN
    PERFORM public.admin_set_cap_variant_stock(v_cap_variant_id, 999, NULL);
    RAISE EXCEPTION 'Un usuario no-admin NO debía poder modificar el inventario de gorras';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Solo un administrador puede modificar el inventario' THEN
      RAISE NOTICE 'OK: usuario no-admin correctamente rechazado (%)', SQLERRM;
    ELSE RAISE;
    END IF;
  END;
END $$;

RESET ROLE;
DO $$
DECLARE
  v_cap_variant_id UUID;
BEGIN
  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;
  ASSERT (SELECT on_hand FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id) = 5,
    'El intento no-admin no debía haber modificado el stock real de la gorra';
  RAISE NOTICE 'OK: el stock real de la gorra sigue en 5 tras el intento no-admin';
END $$;

ROLLBACK;

-- ============================================================
-- BLOQUE 8 — Concurrencia (requiere DOS sesiones/pestañas reales del SQL
-- Editor, no se puede automatizar en un solo script secuencial).
-- ============================================================
-- 1) En una pestaña, deja una gorra con exactamente 1 unidad disponible
--    (ejecuta y COMMIT, no dentro de una transacción que hagas ROLLBACK):
--
--    BEGIN;
--    UPDATE public.cap_variant_stock SET on_hand = 1, reserved = 0
--    WHERE variant_id = '<uuid real de una cap_variants>';
--    COMMIT;
--
-- 2) Abre DOS pestañas nuevas. En AMBAS pega (sin ejecutar todavía):
--
--    SELECT public.reserve_cap_variant_stock('<misma uuid>', 1);
--
-- 3) Ejecuta las dos lo más simultáneamente posible.
--
-- Resultado esperado: una devuelve `true`, la otra `false` — nunca las
-- dos `true`. Verifica después:
--
--    SELECT on_hand, reserved FROM public.cap_variant_stock
--    WHERE variant_id = '<misma uuid>';
--
-- Debe quedar reserved = 1 (nunca 2), es decir reserved <= on_hand se
-- mantuvo siempre. Limpia con:
--
--    UPDATE public.cap_variant_stock SET reserved = 0
--    WHERE variant_id = '<misma uuid>';
-- ============================================================

-- ============================================================
-- BLOQUE 9 — Corrección urgente "Wompi aprueba pero el pedido no se crea":
-- cómo leer el diagnóstico agregado por la migración
-- 20260910000000_finalize_wompi_payment_diagnostics.sql si, en un pago
-- REAL (no en este script, que solo prueba con datos de prueba y hace
-- ROLLBACK), finalize_wompi_payment_attempt devuelve attempt_status
-- 'error' o 'stock_conflict'.
--
-- 1) Busca el intento por su referencia (la ves en la URL de
--    redirección de Wompi o en los logs del servidor, ver
--    processWompiTransactionUpdate en wompi_payment_service.ts):
--
--    SELECT id, reference, status, last_error, last_error_detail,
--           order_id, wompi_transaction_id
--    FROM public.payment_attempts
--    WHERE reference = '<referencia real>';
--
-- 2) Si status = 'error', last_error trae el SQLSTATE + mensaje exactos
--    (formato '[XXXXX] mensaje'), y last_error_detail trae el detail y
--    el context de PL/pgSQL (dónde exactamente dentro de
--    finalize_wompi_payment_attempt/transition_stock_reservation
--    ocurrió). Esto es lo que antes de esta corrección solo existía en
--    los logs de Postgres (no visibles en la app) — ahora queda
--    persistido en la fila y también en los logs de Postgres vía
--    RAISE WARNING (Logs > Postgres Logs en el dashboard de Supabase,
--    filtrando por "finalize_wompi_payment_attempt" o
--    "transition_stock_reservation").
--
-- 3) La reserva correspondiente a un intento en 'error' queda
--    'released' automáticamente (ver el migration): confírmalo con
--
--    SELECT sr.id, sr.status FROM public.stock_reservations sr
--    WHERE sr.payment_attempt_id = '<id del intento anterior>';
--
--    Esto significa que el stock NUNCA queda "atascado" reservado
--    aunque falle la creación del pedido — es la garantía de
--    atomicidad que pidió la especificación (nunca stock descontado
--    sin pedido, nunca pedido sin stock descontado).
-- ============================================================
