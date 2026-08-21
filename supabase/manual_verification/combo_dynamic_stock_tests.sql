-- ============================================================
-- Verificación manual — Inventario dinámico de Combos
-- ============================================================
-- NO es una migración: pégalo en el SQL Editor de Supabase DESPUÉS de
-- aplicar, en orden:
--   20260913000000_combo_tshirt_items_color.sql
--   20260913010000_combo_derived_stock_availability.sql
--   20260913020000_prepare_wompi_payment_combo_stock.sql
--
-- Todo el script corre dentro de UNA transacción que termina en ROLLBACK:
-- no deja ningún dato nuevo ni modifica stock real, sin importar cuántas
-- veces se ejecute. Reutiliza una camiseta (con al menos 2 tallas para el
-- mismo color) y una gorra YA EXISTENTES en el catálogo (mismo criterio que
-- order_items_constraint_negative_tests.sql: nunca asume IDs fijos ni
-- inventa un producto completo desde cero, evita cualquier suposición sobre
-- columnas de `tshirt`/`cap` que esta auditoría no verificó por completo al
-- ser tablas drift) — pero SÍ crea su propio Combo/combo_tshirt_items/
-- combo_cap_items/combo_sizes y su propio stock de prueba sobre esas
-- variantes reales (tablas 100% versionadas, esquema conocido con certeza),
-- todo descartado al final.
--
-- Requisito para que este script corra: el catálogo debe tener al menos
-- un género, al menos una camiseta con 2+ tallas para un mismo color, y al
-- menos una gorra con su variante. Si falla en el bloque 0 (SETUP), es
-- porque el catálogo de prueba no cumple ese mínimo.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_gender_id           UUID;
  v_tshirt_id            UUID;
  v_tshirt_color          TEXT;
  v_tshirt_name            TEXT;
  v_tshirt_price            NUMERIC;
  v_size_a                   TEXT;
  v_size_b                    TEXT;
  v_variant_a_id                UUID;
  v_variant_b_id                 UUID;
  v_cap_id                        UUID;
  v_cap_variant_id                 UUID;
  v_cap_name                        TEXT;
  v_cap_price                        NUMERIC;
  v_combo_id                          UUID;
  v_low_stock_threshold                 INT;

  v_reference       TEXT;
  v_amount          BIGINT;
  v_attempt_id       UUID;
  v_reservation_id     UUID;
  v_order_id             UUID;
  v_order_reference       TEXT;
  v_already_processed      BOOLEAN;
  v_attempt_status           TEXT;

  v_available       INT;
  v_out_of_stock    BOOLEAN;
  v_low_stock       BOOLEAN;
  v_on_hand         INT;
  v_reserved        INT;
  v_count           INT;
  v_error_caught    BOOLEAN;
  v_payment_attempts_before INT;
BEGIN
  -- ============================================================
  -- 0. SETUP — fixtures sobre catálogo existente
  -- ============================================================
  SELECT g.id INTO v_gender_id FROM public.genders g LIMIT 1;
  IF v_gender_id IS NULL THEN
    RAISE EXCEPTION 'SETUP: no hay ningún género en el catálogo, no se puede crear el Combo de prueba';
  END IF;

  -- Camiseta+color con al menos 2 tallas distintas (para poder probar
  -- "una talla agotada, otra sigue disponible").
  SELECT tv.tshirt_id, tv.color INTO v_tshirt_id, v_tshirt_color
  FROM public.tshirt_variants tv
  GROUP BY tv.tshirt_id, tv.color
  HAVING COUNT(DISTINCT tv.size) >= 2
  LIMIT 1;

  IF v_tshirt_id IS NULL THEN
    RAISE EXCEPTION 'SETUP: no se encontró ninguna camiseta con 2+ tallas para el mismo color — este script requiere al menos una para probar disponibilidad por talla';
  END IF;

  SELECT t.name, t.price INTO v_tshirt_name, v_tshirt_price FROM public.tshirt t WHERE t.id = v_tshirt_id;

  SELECT tv.size, tv.id INTO v_size_a, v_variant_a_id
  FROM public.tshirt_variants tv
  WHERE tv.tshirt_id = v_tshirt_id AND tv.color = v_tshirt_color
  ORDER BY tv.size LIMIT 1;

  SELECT tv.size, tv.id INTO v_size_b, v_variant_b_id
  FROM public.tshirt_variants tv
  WHERE tv.tshirt_id = v_tshirt_id AND tv.color = v_tshirt_color AND tv.size <> v_size_a
  ORDER BY tv.size LIMIT 1;

  SELECT c.id, c.name, c.price INTO v_cap_id, v_cap_name, v_cap_price FROM public.cap c LIMIT 1;
  IF v_cap_id IS NULL THEN
    RAISE EXCEPTION 'SETUP: no hay ninguna gorra en el catálogo, no se puede crear el Combo de prueba';
  END IF;

  SELECT cv.id INTO v_cap_variant_id FROM public.cap_variants cv WHERE cv.cap_id = v_cap_id LIMIT 1;

  SELECT s.low_stock_threshold INTO v_low_stock_threshold FROM public.stock_reservation_settings s WHERE s.id = 1;

  -- Stock de prueba: talla A con 2 disponibles, talla B YA agotada (0), gorra con 5.
  DELETE FROM public.tshirt_variant_stock WHERE variant_id IN (v_variant_a_id, v_variant_b_id);
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES
    (v_variant_a_id, 2, 0),
    (v_variant_b_id, 0, 0);

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 5, 0);

  -- Combo de prueba: 1x camiseta (color fijo v_tshirt_color) + 1x gorra,
  -- tallas habilitadas = {A, B}.
  INSERT INTO public.combo (name, slug, price, description, gender_id)
  VALUES ('Combo prueba stock dinámico', 'combo-prueba-stock-dinamico-' || substr(gen_random_uuid()::text, 1, 8), 99000, 'fixture de prueba', v_gender_id)
  RETURNING id INTO v_combo_id;

  INSERT INTO public.combo_tshirt_items (combo_id, tshirt_id, quantity, color) VALUES (v_combo_id, v_tshirt_id, 1, v_tshirt_color);
  INSERT INTO public.combo_cap_items (combo_id, cap_id, quantity) VALUES (v_combo_id, v_cap_id, 1);
  INSERT INTO public.combo_sizes (combo_id, size) VALUES (v_combo_id, v_size_a), (v_combo_id, v_size_b);

  RAISE NOTICE 'SETUP OK — tshirt=% color=% talla_A=%(2 disp) talla_B=%(0 disp) cap=%(5 disp) combo=%',
    v_tshirt_id, v_tshirt_color, v_size_a, v_size_b, v_cap_id, v_combo_id;


  -- ============================================================
  -- 1. Disponibilidad dinámica + por talla (get_combo_availability)
  -- ============================================================
  SELECT ga.available, ga.is_out_of_stock, ga.is_low_stock
  INTO v_available, v_out_of_stock, v_low_stock
  FROM public.get_combo_availability(ARRAY[v_combo_id]) ga
  WHERE ga.size = v_size_a;

  IF v_available IS DISTINCT FROM 2 OR v_out_of_stock IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'TEST 1a FALLÓ: talla % esperaba available=2 is_out_of_stock=false, obtuvo available=% is_out_of_stock=%', v_size_a, v_available, v_out_of_stock;
  END IF;
  IF v_low_stock IS DISTINCT FROM (2 < v_low_stock_threshold) THEN
    RAISE EXCEPTION 'TEST 1a FALLÓ: is_low_stock inconsistente con low_stock_threshold=%', v_low_stock_threshold;
  END IF;

  SELECT ga.available, ga.is_out_of_stock
  INTO v_available, v_out_of_stock
  FROM public.get_combo_availability(ARRAY[v_combo_id]) ga
  WHERE ga.size = v_size_b;

  IF v_available IS DISTINCT FROM 0 OR v_out_of_stock IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'TEST 1b FALLÓ: talla % (ya agotada) esperaba available=0 is_out_of_stock=true, obtuvo available=% is_out_of_stock=%', v_size_b, v_available, v_out_of_stock;
  END IF;

  RAISE NOTICE 'TEST 1 OK — disponibilidad dinámica por talla: % disponible=2, % agotada=0';


  -- ============================================================
  -- 2. Combo agotado cuando el componente llega a 0, y vuelve a estar
  -- disponible cuando el componente vuelve a tener stock
  -- ============================================================
  UPDATE public.tshirt_variant_stock SET on_hand = 0 WHERE variant_id = v_variant_a_id;

  SELECT ga.available, ga.is_out_of_stock INTO v_available, v_out_of_stock
  FROM public.get_combo_availability(ARRAY[v_combo_id]) ga WHERE ga.size = v_size_a;

  IF v_available IS DISTINCT FROM 0 OR v_out_of_stock IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'TEST 2a FALLÓ: tras poner on_hand=0, esperaba available=0 is_out_of_stock=true, obtuvo available=% is_out_of_stock=%', v_available, v_out_of_stock;
  END IF;

  UPDATE public.tshirt_variant_stock SET on_hand = 2 WHERE variant_id = v_variant_a_id;

  SELECT ga.available, ga.is_out_of_stock INTO v_available, v_out_of_stock
  FROM public.get_combo_availability(ARRAY[v_combo_id]) ga WHERE ga.size = v_size_a;

  IF v_available IS DISTINCT FROM 2 OR v_out_of_stock IS DISTINCT FROM FALSE THEN
    RAISE EXCEPTION 'TEST 2b FALLÓ: tras restock a on_hand=2, esperaba available=2 is_out_of_stock=false, obtuvo available=% is_out_of_stock=%', v_available, v_out_of_stock;
  END IF;

  RAISE NOTICE 'TEST 2 OK — combo se agota y se recupera automáticamente con el componente';


  -- ============================================================
  -- 3. Venta individual de la camiseta afecta la disponibilidad del combo
  -- ============================================================
  IF NOT public.reserve_tshirt_variant_stock(v_variant_a_id, 2) THEN
    RAISE EXCEPTION 'TEST 3 SETUP FALLÓ: no se pudo reservar las 2 unidades directamente';
  END IF;

  SELECT ga.available, ga.is_out_of_stock INTO v_available, v_out_of_stock
  FROM public.get_combo_availability(ARRAY[v_combo_id]) ga WHERE ga.size = v_size_a;

  IF v_available IS DISTINCT FROM 0 OR v_out_of_stock IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'TEST 3 FALLÓ: tras reservar (simular venta individual) las 2 unidades, esperaba available=0, obtuvo %', v_available;
  END IF;

  -- Libera lo reservado en este test (no fue una compra real) para dejar
  -- limpio el estado antes de los siguientes escenarios.
  UPDATE public.tshirt_variant_stock SET reserved = 0 WHERE variant_id = v_variant_a_id;

  RAISE NOTICE 'TEST 3 OK — venta/reserva individual de un componente agota el combo en esa talla';


  -- ============================================================
  -- 4. Compra de Combo vía prepare_wompi_payment + finalize (APPROVED):
  -- descuenta TODOS sus componentes, crea 1 solo order_item de tipo combo
  -- ============================================================
  SELECT p.reference, p.amount_in_cents, p.attempt_id
  INTO v_reference, v_amount, v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-combo-stock@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_combo_id, 'product_id', v_combo_id, 'product_type', 'combo',
      'quantity', 1, 'unit_price', 99000, 'product_name', 'Combo prueba stock dinámico',
      'size', v_size_a, 'image_url', 'https://example.com/combo.webp'
    ))
  ) p;

  SELECT id INTO v_reservation_id FROM public.stock_reservations WHERE payment_attempt_id = v_attempt_id;
  IF v_reservation_id IS NULL THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: prepare_wompi_payment no creó ninguna stock_reservations para el Combo';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.stock_reservation_items sri WHERE sri.reservation_id = v_reservation_id AND sri.source_combo_id = v_combo_id;
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: esperaba 2 stock_reservation_items con source_combo_id=% (1 camiseta + 1 gorra), encontró %', v_combo_id, v_count;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_a_id;
  IF v_on_hand <> 2 OR v_reserved <> 1 THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: tras reservar el Combo, esperaba tshirt on_hand=2 reserved=1, obtuvo on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  IF v_on_hand <> 5 OR v_reserved <> 1 THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: tras reservar el Combo, esperaba cap on_hand=5 reserved=1, obtuvo on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  SELECT f.order_id, f.order_reference, f.already_processed, f.attempt_status
  INTO v_order_id, v_order_reference, v_already_processed, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-combo-1', 'APPROVED', v_amount, 'COP', '{}'::jsonb) f;

  IF v_order_id IS NULL OR v_attempt_status <> 'approved' THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: finalize_wompi_payment_attempt no aprobó el pedido del Combo (status=%)', v_attempt_status;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.order_items oi WHERE oi.order_id = v_order_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: esperaba exactamente 1 order_item (el Combo, sin explotar en componentes), encontró %', v_count;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_a_id;
  IF v_on_hand <> 1 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: tras aprobar, esperaba tshirt on_hand=1 reserved=0 (se vendió 1 unidad real), obtuvo on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  IF v_on_hand <> 4 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: tras aprobar, esperaba cap on_hand=4 reserved=0, obtuvo on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.inventory_movements im WHERE im.order_id = v_order_id AND im.movement_type = 'sale';
  IF v_count <> 2 THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: esperaba 2 inventory_movements(sale) (camiseta+gorra) para el pedido del Combo, encontró %', v_count;
  END IF;

  RAISE NOTICE 'TEST 4 OK — comprar 1 Combo reserva y luego descuenta TODOS sus componentes reales, sin explotar order_items';


  -- ============================================================
  -- 5. Idempotencia Wompi: reenviar el mismo webhook APPROVED no duplica
  -- nada ni vuelve a descontar stock
  -- ============================================================
  SELECT f.order_id, f.already_processed, f.attempt_status
  INTO v_order_id, v_already_processed, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-combo-1', 'APPROVED', v_amount, 'COP', '{}'::jsonb) f;

  IF v_already_processed IS DISTINCT FROM TRUE THEN
    RAISE EXCEPTION 'TEST 5 FALLÓ: reenviar el mismo webhook APPROVED debía devolver already_processed=true, obtuvo %', v_already_processed;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_a_id;
  IF v_on_hand <> 1 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 5 FALLÓ: el reenvío del webhook NO debía volver a descontar stock, pero on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  RAISE NOTICE 'TEST 5 OK — idempotencia: reenviar el webhook de un Combo ya aprobado no repite nada';


  -- ============================================================
  -- 6. Reintento de un payment_attempt después de un fallo INTERNO (no de
  -- Wompi): la reserva de un Combo se mantiene activa y el reintento
  -- completa la compra sin volver a reservar
  -- ============================================================
  SELECT p.reference, p.amount_in_cents, p.attempt_id
  INTO v_reference, v_amount, v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-combo-retry@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_combo_id, 'product_id', v_combo_id, 'product_type', 'combo',
      'quantity', 1, 'unit_price', 99000, 'product_name', 'Combo prueba stock dinámico',
      'size', v_size_a, 'image_url', 'https://example.com/combo.webp'
    ))
  ) p;

  SELECT id INTO v_reservation_id FROM public.stock_reservations WHERE payment_attempt_id = v_attempt_id;

  -- Corrompe a propósito el snapshot ya guardado (simula un fallo interno
  -- real, ej. un dato corrupto) para forzar que finalize_wompi_payment_attempt
  -- reviente DENTRO del bloque EXCEPTION WHEN OTHERS al construir el INSERT
  -- de `orders` — sin tocar ninguna tabla de esquema, solo el payload JSONB
  -- de ESTE payment_attempt de prueba.
  UPDATE public.payment_attempts
  SET checkout_payload = jsonb_set(checkout_payload, '{total}', '"no-es-un-numero"'::jsonb)
  WHERE id = v_attempt_id;

  SELECT f.order_id, f.attempt_status
  INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-combo-retry', 'APPROVED', v_amount, 'COP', '{}'::jsonb) f;

  IF v_order_id IS NOT NULL OR v_attempt_status <> 'error' THEN
    RAISE EXCEPTION 'TEST 6a FALLÓ: esperaba que el fallo interno dejara attempt_status=error sin order_id, obtuvo order_id=% status=%', v_order_id, v_attempt_status;
  END IF;

  SELECT sr.status INTO v_attempt_status FROM public.stock_reservations sr WHERE sr.id = v_reservation_id;
  IF v_attempt_status <> 'active' THEN
    RAISE EXCEPTION 'TEST 6b FALLÓ: un fallo INTERNO (no de Wompi) NUNCA debe liberar la reserva del Combo — status=%, esperaba active', v_attempt_status;
  END IF;

  SELECT reserved INTO v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_a_id;
  IF v_reserved <> 1 THEN
    RAISE EXCEPTION 'TEST 6b FALLÓ: la unidad de camiseta reservada para el Combo debía seguir reservada (reserved=1), obtuvo %', v_reserved;
  END IF;

  -- Corrige el payload (equivalente a que el bug se resuelva) y reintenta:
  -- debe completar la compra usando la MISMA reserva, sin volver a llamar a
  -- reserve_tshirt_variant_stock/reserve_cap_variant_stock.
  UPDATE public.payment_attempts
  SET checkout_payload = jsonb_set(checkout_payload, '{total}', '99000'::jsonb)
  WHERE id = v_attempt_id;

  SELECT f.order_id, f.attempt_status
  INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-combo-retry', 'APPROVED', v_amount, 'COP', '{}'::jsonb) f;

  IF v_order_id IS NULL OR v_attempt_status <> 'approved' THEN
    RAISE EXCEPTION 'TEST 6c FALLÓ: el reintento tras corregir el payload debía aprobar el pedido, obtuvo order_id=% status=%', v_order_id, v_attempt_status;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_a_id;
  IF v_on_hand <> 0 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 6c FALLÓ: tras el reintento aprobado, esperaba tshirt on_hand=0 reserved=0, obtuvo on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  RAISE NOTICE 'TEST 6 OK — reintento tras fallo interno: la reserva de un Combo NO se libera y el reintento completa la venta sin duplicar reservas';


  -- ============================================================
  -- 7. Expiración de reserva: libera TODOS los componentes del Combo, y un
  -- pago aprobado DESPUÉS de expirar queda en stock_conflict (no crea pedido)
  -- ============================================================
  UPDATE public.tshirt_variant_stock SET on_hand = 3, reserved = 0 WHERE variant_id = v_variant_a_id;
  UPDATE public.cap_variant_stock SET on_hand = 5, reserved = 0 WHERE variant_id = v_cap_variant_id;

  SELECT p.reference, p.amount_in_cents, p.attempt_id
  INTO v_reference, v_amount, v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-combo-expira@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_combo_id, 'product_id', v_combo_id, 'product_type', 'combo',
      'quantity', 1, 'unit_price', 99000, 'product_name', 'Combo prueba stock dinámico',
      'size', v_size_a, 'image_url', 'https://example.com/combo.webp'
    ))
  ) p;

  SELECT id INTO v_reservation_id FROM public.stock_reservations WHERE payment_attempt_id = v_attempt_id;

  -- Fuerza la expiración (sin esperar el TTL real).
  UPDATE public.stock_reservations SET expires_at = NOW() - INTERVAL '1 minute' WHERE id = v_reservation_id;

  SELECT COUNT(*) INTO v_count FROM public.release_expired_stock_reservations() r WHERE r.released_reservation_id = v_reservation_id;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'TEST 7a FALLÓ: release_expired_stock_reservations debía liberar la reserva expirada del Combo';
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_a_id;
  IF v_on_hand <> 3 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 7a FALLÓ: tras expirar, esperaba tshirt on_hand=3 (sin tocar, nunca se vendió) reserved=0, obtuvo on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  IF v_on_hand <> 5 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 7a FALLÓ: tras expirar, esperaba cap on_hand=5 reserved=0, obtuvo on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  -- Wompi aprueba TARDE, después de que la reserva ya expiró: nunca debe
  -- crear el pedido ni volver a tocar stock.
  SELECT f.order_id, f.attempt_status
  INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-combo-tarde', 'APPROVED', v_amount, 'COP', '{}'::jsonb) f;

  IF v_order_id IS NOT NULL OR v_attempt_status <> 'stock_conflict' THEN
    RAISE EXCEPTION 'TEST 7b FALLÓ: un APPROVED tardío (reserva ya expirada) debía devolver stock_conflict sin pedido, obtuvo order_id=% status=%', v_order_id, v_attempt_status;
  END IF;

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_a_id;
  IF v_on_hand <> 3 OR v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 7b FALLÓ: un APPROVED tardío NUNCA debe descontar stock, pero on_hand=% reserved=%', v_on_hand, v_reserved;
  END IF;

  RAISE NOTICE 'TEST 7 OK — la reserva de un Combo expira liberando TODOS sus componentes; un pago aprobado tarde queda en stock_conflict sin tocar stock';


  -- ============================================================
  -- 8. Stock insuficiente: comprar un Combo sin stock suficiente aborta
  -- SIN crear ninguna reserva ni payment_attempt (rollback completo)
  -- ============================================================
  UPDATE public.tshirt_variant_stock SET on_hand = 0, reserved = 0 WHERE variant_id = v_variant_a_id;

  SELECT COUNT(*) INTO v_payment_attempts_before FROM public.payment_attempts;

  v_error_caught := FALSE;
  BEGIN
    PERFORM p.attempt_id FROM public.prepare_wompi_payment(
      'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
      'Cliente Prueba', 'verificacion-combo-sinstock@example.com', '123456789', '3001234567',
      jsonb_build_array(jsonb_build_object(
        'variant_id', v_combo_id, 'product_id', v_combo_id, 'product_type', 'combo',
        'quantity', 1, 'unit_price', 99000, 'product_name', 'Combo prueba stock dinámico',
        'size', v_size_a, 'image_url', 'https://example.com/combo.webp'
      ))
    ) p;
  EXCEPTION WHEN OTHERS THEN
    v_error_caught := TRUE;
    IF SQLERRM NOT LIKE '%No hay suficiente stock disponible%' THEN
      RAISE EXCEPTION 'TEST 8 FALLÓ: esperaba el mensaje de stock insuficiente, obtuvo: %', SQLERRM;
    END IF;
  END;

  IF NOT v_error_caught THEN
    RAISE EXCEPTION 'TEST 8 FALLÓ: comprar el Combo sin stock de un componente debía abortar con excepción';
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.payment_attempts;
  IF v_count <> v_payment_attempts_before THEN
    RAISE EXCEPTION 'TEST 8 FALLÓ: un intento fallido no debía dejar ningún payment_attempts nuevo (rollback completo de la función)';
  END IF;

  RAISE NOTICE 'TEST 8 OK — stock insuficiente en un componente aborta la compra del Combo sin dejar rastro';


  -- ============================================================
  -- 9. Rollback completo con carrito MIXTO: una camiseta suelta con stock
  -- válido + un Combo sin stock -> NINGUNA de las dos líneas queda reservada
  -- ============================================================
  UPDATE public.tshirt_variant_stock SET on_hand = 10, reserved = 0 WHERE variant_id = v_variant_b_id; -- talla B, stock de sobra
  -- v_variant_a_id (componente del Combo) sigue en on_hand=0 desde el TEST 8.

  v_error_caught := FALSE;
  BEGIN
    PERFORM p.attempt_id FROM public.prepare_wompi_payment(
      'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
      'Cliente Prueba', 'verificacion-combo-mixto@example.com', '123456789', '3001234567',
      jsonb_build_array(
        jsonb_build_object(
          'variant_id', v_variant_b_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
          'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', v_tshirt_name,
          'image_url', 'https://example.com/tshirt.webp'
        ),
        jsonb_build_object(
          'variant_id', v_combo_id, 'product_id', v_combo_id, 'product_type', 'combo',
          'quantity', 1, 'unit_price', 99000, 'product_name', 'Combo prueba stock dinámico',
          'size', v_size_a, 'image_url', 'https://example.com/combo.webp'
        )
      )
    ) p;
  EXCEPTION WHEN OTHERS THEN
    v_error_caught := TRUE;
  END;

  IF NOT v_error_caught THEN
    RAISE EXCEPTION 'TEST 9 FALLÓ: el carrito mixto (camiseta válida + Combo sin stock) debía abortar completo';
  END IF;

  SELECT reserved INTO v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_b_id;
  IF v_reserved <> 0 THEN
    RAISE EXCEPTION 'TEST 9 FALLÓ: la camiseta suelta del carrito mixto NO debía quedar reservada (rollback completo de la transacción), reserved=%', v_reserved;
  END IF;

  RAISE NOTICE 'TEST 9 OK — un Combo sin stock revierte también las líneas válidas del mismo carrito (atomicidad de todo el checkout)';


  -- ============================================================
  -- NOTA — Concurrencia (dos clientes comprando el último Combo a la vez):
  -- no se puede simular con un único DO $$ (una sola transacción/sesión).
  -- La garantía viene de reserve_tshirt_variant_stock/reserve_cap_variant_stock
  -- (ver 20260906010000/20260909000000): cada una hace UN SOLO
  -- UPDATE ... WHERE on_hand - reserved >= cantidad, que bloquea la fila y
  -- re-evalúa la condición en el mismo paso — dos transacciones concurrentes
  -- sobre la MISMA fila de tshirt_variant_stock/cap_variant_stock (el mismo
  -- componente real del mismo Combo) serializan ahí: una gana, la otra
  -- recibe FALSE -> RAISE EXCEPTION -> su prepare_wompi_payment aborta
  -- completo. Esta migración no cambia ese mecanismo, solo lo invoca más
  -- veces (una por componente) — hereda la misma garantía sin código nuevo.
  --
  -- Para verificarlo manualmente con DOS sesiones reales del SQL Editor:
  --   1. Deja un componente del Combo con exactamente 1 unidad disponible.
  --   2. En la Sesión A: BEGIN; SELECT * FROM prepare_wompi_payment(...);
  --      -- no hagas COMMIT todavía.
  --   3. En la Sesión B (en paralelo): SELECT * FROM prepare_wompi_payment(...);
  --      con el mismo Combo -- debe quedar bloqueada esperando a la Sesión A.
  --   4. COMMIT en la Sesión A -> la Sesión B se desbloquea y su llamada
  --      falla con "No hay suficiente stock disponible".
  -- ============================================================


  RAISE NOTICE '============================================================';
  RAISE NOTICE 'TODOS LOS TESTS DE STOCK DINÁMICO DE COMBOS PASARON';
  RAISE NOTICE '============================================================';
END $$;

ROLLBACK;
