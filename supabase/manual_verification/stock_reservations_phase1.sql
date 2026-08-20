-- ============================================================
-- Verificación manual — Fase 1 de STOCK (reservas de inventario)
-- ============================================================
-- Este archivo NO es una migración (no vive en supabase/migrations, no lo
-- ejecuta el CLI de Supabase automáticamente). Es un script para pegar en
-- el SQL Editor de tu proyecto Supabase, DESPUÉS de aplicar las 3
-- migraciones de esta fase:
--   20260906000000_stock_reservations_schema.sql
--   20260906010000_stock_reservations_functions.sql
--   20260906020000_checkout_stock_reservations_integration.sql
--
-- No existe infraestructura de tests SQL (pgTAP) ni Supabase local en
-- este repo — la suite `npm run test` (vitest) solo cubre wrappers
-- TypeScript que mockean la respuesta de las RPC, nunca el comportamiento
-- real de Postgres (atomicidad, locks, triggers). Este script es el
-- reemplazo práctico para verificar eso.
--
-- Corre TODO el bloque de una sola vez: está envuelto en una transacción
-- que termina en ROLLBACK, así que no deja datos de prueba en tu base
-- (los RAISE NOTICE sí quedan visibles en el panel de resultados). Si
-- quieres inspeccionar el estado final a mano, cambia el ROLLBACK final
-- por COMMIT antes de correrlo.
--
-- La sección 8 (concurrencia real) SÍ requiere dos pestañas distintas del
-- SQL Editor abiertas al mismo tiempo — no se puede simular con una sola
-- sesión secuencial, ver instrucciones en esa sección.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_tshirt_id        UUID;
  v_variant_id        UUID;
  v_variant_color      TEXT;
  v_variant_size        TEXT;
  v_tshirt_price          NUMERIC;
  v_ok                       BOOLEAN;
  v_attempt_id                UUID;
  v_reference                   TEXT;
  v_reservation_id                UUID;
  v_reservation_status               TEXT;
  v_on_hand                             INT;
  v_reserved                             INT;
  v_order_id                              UUID;
  v_already_processed                      BOOLEAN;
  v_attempt_status                          TEXT;
  v_movement_count                           INT;
BEGIN
  -------------------------------------------------------------
  -- 0. Elegir una variante real de camiseta para las pruebas
  -------------------------------------------------------------
  SELECT tv.id, tv.tshirt_id, tv.color, tv.size, t.price
  INTO v_variant_id, v_tshirt_id, v_variant_color, v_variant_size, v_tshirt_price
  FROM public.tshirt_variants tv
  JOIN public.tshirt t ON t.id = tv.tshirt_id
  LIMIT 1;

  IF v_variant_id IS NULL THEN
    RAISE EXCEPTION 'No hay ninguna tshirt_variants en la base — crea al menos una camiseta con variantes antes de correr esta verificación';
  END IF;

  RAISE NOTICE '--- Usando variante % (tshirt %, % %) ---', v_variant_id, v_tshirt_id, v_variant_color, v_variant_size;

  -------------------------------------------------------------
  -- 1. Backfill de la migración: la variante ya tiene fila con
  --    on_hand=0. Se sobreescribe a 5 para poder probar el resto.
  -------------------------------------------------------------
  UPDATE public.tshirt_variant_stock SET on_hand = 5, reserved = 0 WHERE variant_id = v_variant_id;
  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 5 AND v_reserved = 0, 'Setup inicial de stock incorrecto';
  RAISE NOTICE 'OK 1: on_hand=5 reserved=0 -> disponible=%', v_on_hand - v_reserved;

  -------------------------------------------------------------
  -- 2. Reserva simple exitosa (2 de 5 disponibles)
  -------------------------------------------------------------
  v_ok := public.reserve_tshirt_variant_stock(v_variant_id, 2);
  ASSERT v_ok = TRUE, 'Reserva de 2 unidades (con 5 disponibles) debía tener éxito';
  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 5 AND v_reserved = 2, 'reserve_tshirt_variant_stock no debe tocar on_hand, solo reserved';
  RAISE NOTICE 'OK 2: reserva de 2 unidades -> on_hand=5 reserved=2 (disponible=3)';

  -------------------------------------------------------------
  -- 3. Reserva que excede lo disponible debe fallar sin modificar nada
  -------------------------------------------------------------
  v_ok := public.reserve_tshirt_variant_stock(v_variant_id, 10);
  ASSERT v_ok = FALSE, 'Reservar 10 unidades con solo 3 disponibles debía fallar';
  SELECT reserved INTO v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_reserved = 2, 'Un intento de reserva fallido no debe alterar reserved';
  RAISE NOTICE 'OK 3: reservar 10 (solo 3 disponibles) rechazado correctamente, reserved sigue en 2';

  -- Revertir la reserva manual de este bloque antes de probar el flujo
  -- completo vía prepare_wompi_payment más abajo.
  UPDATE public.tshirt_variant_stock SET reserved = 0 WHERE variant_id = v_variant_id;

  -------------------------------------------------------------
  -- 4. Variante NO rastreada (sin fila en tshirt_variant_stock) debe
  --    seguir comportándose como disponibilidad ilimitada.
  -------------------------------------------------------------
  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  v_ok := public.reserve_tshirt_variant_stock(v_variant_id, 999);
  ASSERT v_ok = TRUE, 'Una variante sin fila de stock debe tratarse como ilimitada (compatibilidad con productos existentes)';
  ASSERT NOT EXISTS (SELECT 1 FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id), 'No debe crearse una fila de stock implícitamente';
  RAISE NOTICE 'OK 4: variante no rastreada -> reserva ilimitada, sin crear fila de stock';

  -- Reponer la fila de stock para el resto de las pruebas.
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_variant_id, 5, 0);

  -------------------------------------------------------------
  -- 5. Flujo completo feliz: prepare_wompi_payment -> reserva -> Wompi
  --    APPROVED -> finalize_wompi_payment_attempt -> pedido + consumo
  -------------------------------------------------------------
  SELECT attempt_id, reference INTO v_attempt_id, v_reference
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789',
    'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase1@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_variant_id,
      'product_id', v_tshirt_id,
      'product_type', 'tshirt',
      'quantity', 2,
      'unit_price', v_tshirt_price,
      'product_name', 'Producto de verificación',
      'image_url', 'https://example.com/x.webp'
    ))
  );

  SELECT id INTO v_reservation_id FROM public.stock_reservations WHERE payment_attempt_id = v_attempt_id;
  ASSERT v_reservation_id IS NOT NULL, 'prepare_wompi_payment debía crear una stock_reservations para un item de camiseta';

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 5 AND v_reserved = 2, 'La reserva debe subir reserved sin tocar on_hand todavía';
  RAISE NOTICE 'OK 5a: prepare_wompi_payment reservó 2 unidades (on_hand=5 reserved=2), reservation=%', v_reservation_id;

  SELECT order_id, already_processed, attempt_status
  INTO v_order_id, v_already_processed, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(
    v_reference, 'wompi-tx-verif-1', 'APPROVED',
    (SELECT amount_in_cents FROM public.payment_attempts WHERE id = v_attempt_id),
    'COP', '{"fake":"payload"}'::jsonb
  );

  ASSERT v_order_id IS NOT NULL AND v_attempt_status = 'approved', 'APPROVED con reserva activa debía crear el pedido';

  SELECT status INTO v_reservation_status FROM public.stock_reservations WHERE id = v_reservation_id;
  ASSERT v_reservation_status = 'consumed', 'La reserva debía quedar consumed tras aprobar el pago';

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3 AND v_reserved = 0, 'Consumir la reserva debe descontar on_hand (5->3) y liberar reserved (2->0)';

  SELECT COUNT(*) INTO v_movement_count FROM public.inventory_movements
  WHERE reservation_id = v_reservation_id AND movement_type = 'sale' AND quantity_delta = -2 AND order_id = v_order_id;
  ASSERT v_movement_count = 1, 'Debía registrarse exactamente un inventory_movements sale con quantity_delta=-2';
  RAISE NOTICE 'OK 5b: APPROVED consumió la reserva -> on_hand=3 reserved=0, order=%, movimiento sale registrado', v_order_id;

  -------------------------------------------------------------
  -- 6. Idempotencia: reintentar el mismo APPROVED no debe duplicar nada
  -------------------------------------------------------------
  SELECT order_id, already_processed, attempt_status
  INTO v_order_id, v_already_processed, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(
    v_reference, 'wompi-tx-verif-1', 'APPROVED',
    (SELECT amount_in_cents FROM public.payment_attempts WHERE id = v_attempt_id),
    'COP', '{"fake":"payload-retry"}'::jsonb
  );
  ASSERT v_already_processed = TRUE, 'Reintentar el mismo APPROVED debía reportar already_processed=TRUE';

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3 AND v_reserved = 0, 'Un webhook duplicado NO debe volver a descontar stock';

  SELECT COUNT(*) INTO v_movement_count FROM public.inventory_movements WHERE reservation_id = v_reservation_id;
  ASSERT v_movement_count = 1, 'Un webhook duplicado NO debe generar un segundo movimiento de inventario';
  RAISE NOTICE 'OK 6: webhook APPROVED duplicado es idempotente (sin doble consumo, sin pedido duplicado)';

  -------------------------------------------------------------
  -- 7. Pago rechazado libera la reserva (sin tocar on_hand)
  -------------------------------------------------------------
  SELECT attempt_id, reference INTO v_attempt_id, v_reference
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789',
    'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase1-b@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', 'Producto de verificación',
      'image_url', 'https://example.com/x.webp'
    ))
  );

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3 AND v_reserved = 1, 'Segunda reserva debía subir reserved a 1 (on_hand sigue en 3)';

  PERFORM public.finalize_wompi_payment_attempt(
    v_reference, 'wompi-tx-verif-2', 'DECLINED', 0, 'COP', '{}'::jsonb
  );

  SELECT status INTO v_reservation_status FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt_id;
  ASSERT v_reservation_status = 'released', 'DECLINED debía liberar la reserva';

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3 AND v_reserved = 0, 'Liberar una reserva NO debe tocar on_hand, solo reserved';
  RAISE NOTICE 'OK 7: DECLINED liberó la reserva sin afectar on_hand (sigue en 3)';

  -- Liberar dos veces no debe fallar ni volver a descontar (idempotencia).
  PERFORM public.finalize_wompi_payment_attempt(
    v_reference, 'wompi-tx-verif-2', 'DECLINED', 0, 'COP', '{}'::jsonb
  );
  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3 AND v_reserved = 0, 'Reintentar DECLINED no debe modificar el stock otra vez';
  RAISE NOTICE 'OK 7b: reintentar DECLINED es idempotente';

  -------------------------------------------------------------
  -- 8. Reserva expirada + APPROVED tardío => NO pedido, NO consumo
  -------------------------------------------------------------
  SELECT attempt_id, reference INTO v_attempt_id, v_reference
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789',
    'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase1-c@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', 'Producto de verificación',
      'image_url', 'https://example.com/x.webp'
    ))
  );

  -- Simula que expiró hace rato (sin esperar 15 minutos reales).
  UPDATE public.stock_reservations SET expires_at = NOW() - INTERVAL '1 hour'
  WHERE payment_attempt_id = v_attempt_id;

  -- Camino A: el job de expiración la marca 'expired' explícitamente.
  PERFORM public.release_expired_stock_reservations();
  SELECT status INTO v_reservation_status FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt_id;
  ASSERT v_reservation_status = 'expired', 'release_expired_stock_reservations debía marcar la reserva como expired';

  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3 AND v_reserved = 0, 'Expirar una reserva NO debe tocar on_hand';
  RAISE NOTICE 'OK 8a: release_expired_stock_reservations expiró la reserva, on_hand intacto en 3';

  -- Wompi aprueba TARDE, después de que la reserva ya expiró: NO debe
  -- crear pedido ni volver a tocar stock.
  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(
    v_reference, 'wompi-tx-verif-3', 'APPROVED',
    (SELECT amount_in_cents FROM public.payment_attempts WHERE id = v_attempt_id),
    'COP', '{}'::jsonb
  );

  ASSERT v_order_id IS NULL AND v_attempt_status = 'stock_conflict', 'APPROVED tardío sobre reserva expirada debía resultar en stock_conflict, sin pedido';
  SELECT on_hand, reserved INTO v_on_hand, v_reserved FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_on_hand = 3 AND v_reserved = 0, 'APPROVED tardío rechazado no debe descontar inventario';
  RAISE NOTICE 'OK 8b: APPROVED tardío sobre reserva expirada -> stock_conflict, sin pedido, sin descuento de stock';

  -- Idempotencia también en este caso: reintentar debe seguir sin crear
  -- pedido ni volver a evaluar nada.
  SELECT order_id, already_processed, attempt_status INTO v_order_id, v_already_processed, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(
    v_reference, 'wompi-tx-verif-3', 'APPROVED',
    (SELECT amount_in_cents FROM public.payment_attempts WHERE id = v_attempt_id),
    'COP', '{}'::jsonb
  );
  ASSERT v_order_id IS NULL AND v_already_processed = TRUE AND v_attempt_status = 'stock_conflict', 'Reintentar sobre un stock_conflict ya resuelto debe ser idempotente';
  RAISE NOTICE 'OK 8c: reintentar el webhook sobre un stock_conflict ya registrado es idempotente';

  -------------------------------------------------------------
  -- 9. Self-healing: expires_at ya pasado pero status todavía 'active'
  --    (el cron no ha corrido) — finalize debe detectarlo igual.
  -------------------------------------------------------------
  SELECT attempt_id, reference INTO v_attempt_id, v_reference
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789',
    'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-fase1-d@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', 'Producto de verificación',
      'image_url', 'https://example.com/x.webp'
    ))
  );

  UPDATE public.stock_reservations SET expires_at = NOW() - INTERVAL '1 minute'
  WHERE payment_attempt_id = v_attempt_id;
  -- NO se llama release_expired_stock_reservations() acá a propósito: se
  -- prueba que finalize_wompi_payment_attempt se autoprotege sin depender
  -- del cron.

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(
    v_reference, 'wompi-tx-verif-4', 'APPROVED',
    (SELECT amount_in_cents FROM public.payment_attempts WHERE id = v_attempt_id),
    'COP', '{}'::jsonb
  );
  ASSERT v_order_id IS NULL AND v_attempt_status = 'stock_conflict', 'finalize debe autodetectar expires_at vencido aunque status siguiera active';
  SELECT status INTO v_reservation_status FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt_id;
  ASSERT v_reservation_status = 'expired', 'finalize debe dejar la reserva en expired (self-heal), no dejarla colgada en active';
  RAISE NOTICE 'OK 9: self-heal de expiración dentro de finalize_wompi_payment_attempt funciona sin depender del cron';

  -------------------------------------------------------------
  -- 10. Transición inválida bloqueada por el trigger
  -------------------------------------------------------------
  BEGIN
    UPDATE public.stock_reservations SET status = 'active' WHERE id = v_reservation_id;
    RAISE EXCEPTION 'No debía permitirse consumed/expired -> active';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE 'stock_reservations: transición inválida%' THEN
      RAISE NOTICE 'OK 10: el trigger bloqueó correctamente la transición inválida (%)', SQLERRM;
    ELSE
      RAISE;
    END IF;
  END;

  RAISE NOTICE '=== TODAS LAS VERIFICACIONES DE LA FASE 1 PASARON ===';
END $$;

-- Cambia esto a COMMIT si quieres inspeccionar los datos de prueba
-- (payment_attempts/orders/stock_reservations con email
-- verificacion-fase1*@example.com) después de correr el script.
ROLLBACK;

-- ============================================================
-- 11. Concurrencia real — última unidad, dos sesiones simultáneas
-- ============================================================
-- Esto NO se puede probar dentro de un solo script secuencial (por
-- definición, necesita dos transacciones corriendo al mismo tiempo).
-- Pasos:
--
-- 1) En una pestaña del SQL Editor, deja preparada (sin ejecutar aún) una
--    variante con exactamente 1 unidad disponible:
--
--    UPDATE public.tshirt_variant_stock
--    SET on_hand = 1, reserved = 0
--    WHERE variant_id = '<uuid de una variante real>';
--
-- 2) Abre DOS pestañas nuevas del SQL Editor. En AMBAS pega (sin
--    ejecutar todavía):
--
--    SELECT public.reserve_tshirt_variant_stock('<misma uuid de variante>', 1);
--
-- 3) Ejecuta las dos pestañas lo más simultáneamente posible (Ctrl+Enter
--    en una y de inmediato en la otra).
--
-- Resultado esperado: una de las dos devuelve `true`, la otra `false`.
-- Nunca las dos `true`. Verifica después:
--
--    SELECT on_hand, reserved FROM public.tshirt_variant_stock
--    WHERE variant_id = '<misma uuid>';
--
-- Debe quedar reserved = 1 (nunca 2) — es decir, reserved <= on_hand se
-- mantuvo siempre, incluso bajo la carrera. Limpia después con:
--
--    UPDATE public.tshirt_variant_stock SET reserved = 0
--    WHERE variant_id = '<misma uuid>';
-- ============================================================
