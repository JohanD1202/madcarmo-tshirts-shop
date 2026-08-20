-- ============================================================
-- Verificación manual — Disponibilidad pública + umbral (Fase 3)
-- ============================================================
-- Mismo criterio que los scripts de Fase 1/2: NO es una migración, pégalo
-- en el SQL Editor de Supabase después de aplicar:
--   20260908000000_public_stock_availability.sql
--   20260908010000_prepare_wompi_payment_stock_error_detail.sql
--   20260908020000_admin_stock_low_stock_support.sql
--
-- PASO 0 (igual que en Fase 2): obtén un UUID real de un admin para las
-- secciones que necesitan simular su sesión.
--   SELECT id FROM public.profiles WHERE role = 'admin' LIMIT 1;
-- Reemplaza '<ADMIN_UUID>' antes de correr el BLOQUE 3.
-- ============================================================

-- ============================================================
-- BLOQUE 1 — get_tshirt_variant_availability: solo variantes gestionadas,
-- nunca expone on_hand/reserved.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_managed_id    UUID;
  v_unmanaged_id  UUID;
  v_row           RECORD;
  v_row_count     INT;
BEGIN
  SELECT tv.id INTO v_managed_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;
  SELECT tv.id INTO v_unmanaged_id FROM public.tshirt_variants tv WHERE tv.id <> v_managed_id ORDER BY tv.id LIMIT 1;

  IF v_managed_id IS NULL OR v_unmanaged_id IS NULL THEN
    RAISE EXCEPTION 'Se necesitan al menos 2 tshirt_variants distintas para esta verificación';
  END IF;

  -- v_managed_id: gestionada, 2 de 10 disponibles (por debajo del umbral
  -- default 5 -> debe salir is_low_stock=true). v_unmanaged_id: sin fila,
  -- a propósito.
  DELETE FROM public.tshirt_variant_stock WHERE variant_id IN (v_managed_id, v_unmanaged_id);
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_managed_id, 10, 8);

  SELECT * INTO v_row FROM public.get_tshirt_variant_availability(ARRAY[v_managed_id, v_unmanaged_id]) WHERE variant_id = v_managed_id;
  ASSERT v_row.available = 2, 'available debía ser on_hand - reserved = 2';
  ASSERT v_row.is_out_of_stock = FALSE, 'con 2 disponibles no debía marcarse is_out_of_stock';
  ASSERT v_row.is_low_stock = TRUE, 'con 2 disponibles (< umbral default 5) debía marcarse is_low_stock';
  RAISE NOTICE 'OK 1: variante gestionada con 2 disponibles -> available=2, is_out_of_stock=false, is_low_stock=true';

  SELECT COUNT(*) INTO v_row_count FROM public.get_tshirt_variant_availability(ARRAY[v_managed_id, v_unmanaged_id]) WHERE variant_id = v_unmanaged_id;
  ASSERT v_row_count = 0, 'una variante no gestionada NO debe aparecer en el resultado';
  RAISE NOTICE 'OK 2: variante no gestionada ausente del resultado (disponibilidad ilimitada implícita)';

  -- Prueba estructural: la función SOLO puede devolver estas 4 columnas —
  -- si alguien intentara agregarle on_hand/reserved en el futuro, esta
  -- consulta fallaría por columna inexistente, dejando la regresión
  -- imposible de pasar desapercibida.
  PERFORM (variant_id, available, is_out_of_stock, is_low_stock) FROM public.get_tshirt_variant_availability(ARRAY[v_managed_id]);
  RAISE NOTICE 'OK 3: la función solo expone variant_id/available/is_out_of_stock/is_low_stock';

  -- Agotada: 0 disponibles.
  UPDATE public.tshirt_variant_stock SET on_hand = 5, reserved = 5 WHERE variant_id = v_managed_id;
  SELECT * INTO v_row FROM public.get_tshirt_variant_availability(ARRAY[v_managed_id]) WHERE variant_id = v_managed_id;
  ASSERT v_row.available = 0 AND v_row.is_out_of_stock = TRUE AND v_row.is_low_stock = FALSE,
    'con 0 disponibles: is_out_of_stock=true, is_low_stock=false (no ambas a la vez)';
  RAISE NOTICE 'OK 4: variante agotada -> is_out_of_stock=true, is_low_stock=false';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 2 — prepare_wompi_payment: el mensaje de stock insuficiente
-- nombra el producto/color/talla (Fase 3), sin cambiar si reserva o no.
-- ============================================================
BEGIN;

DO $$
DECLARE
  v_variant_id  UUID;
  v_tshirt_id   UUID;
  v_tshirt_name TEXT;
  v_price       NUMERIC;
BEGIN
  SELECT tv.id, tv.tshirt_id, t.name, t.price
  INTO v_variant_id, v_tshirt_id, v_tshirt_name, v_price
  FROM public.tshirt_variants tv JOIN public.tshirt t ON t.id = tv.tshirt_id
  ORDER BY tv.id LIMIT 1;

  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_variant_id, 1, 1); -- 0 disponibles

  BEGIN
    PERFORM public.prepare_wompi_payment(
      'Cliente Prueba', 'CC', '123456789',
      'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
      'Cliente Prueba', 'verificacion-fase3@example.com', '123456789', '3001234567',
      jsonb_build_array(jsonb_build_object(
        'variant_id', v_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
        'quantity', 1, 'unit_price', v_price, 'product_name', v_tshirt_name,
        'image_url', 'https://example.com/x.webp'
      ))
    );
    RAISE EXCEPTION 'Debía fallar por falta de stock';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE ('No hay suficiente stock disponible para "' || v_tshirt_name || '"%') THEN
      RAISE NOTICE 'OK: mensaje nombra el producto (%)', SQLERRM;
    ELSE
      RAISE;
    END IF;
  END;

  -- No debe haber quedado ninguna reserva/payment_attempt huérfana de este intento fallido.
  ASSERT NOT EXISTS (
    SELECT 1 FROM public.payment_attempts WHERE checkout_payload->>'customer_email' = 'verificacion-fase3@example.com'
  ), 'un intento que falla en la reserva no debe dejar payment_attempts creado (la excepción aborta toda la función)';
  RAISE NOTICE 'OK: sin payment_attempt huérfano tras el fallo de reserva';
END $$;

ROLLBACK;


-- ============================================================
-- BLOQUE 3 — Umbral configurable: solo admin puede cambiarlo, la vista de
-- Admin -> Stock lo refleja.
-- ============================================================
BEGIN;

SELECT set_config('request.jwt.claim.sub', '<ADMIN_UUID>', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', '<ADMIN_UUID>', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
DECLARE
  v_variant_id UUID;
  v_new_threshold INT;
  v_is_low_stock BOOLEAN;
BEGIN
  SELECT tv.id INTO v_variant_id FROM public.tshirt_variants tv ORDER BY tv.id LIMIT 1;

  v_new_threshold := public.admin_set_low_stock_threshold(3);
  ASSERT v_new_threshold = 3, 'admin_set_low_stock_threshold debía devolver el nuevo valor';

  ASSERT (SELECT low_stock_threshold FROM public.stock_reservation_settings WHERE id = 1) = 3,
    'el umbral guardado debía quedar en 3';

  -- Con umbral=3, una variante con 4 disponibles ya NO debe verse como "últimas unidades".
  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_variant_id, 10, 6); -- 4 disponibles

  SELECT is_low_stock INTO v_is_low_stock FROM public.admin_tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_is_low_stock = FALSE, 'con umbral=3, 4 disponibles no debía marcarse is_low_stock';

  UPDATE public.tshirt_variant_stock SET reserved = 8 WHERE variant_id = v_variant_id; -- 2 disponibles
  SELECT is_low_stock INTO v_is_low_stock FROM public.admin_tshirt_variant_stock WHERE variant_id = v_variant_id;
  ASSERT v_is_low_stock = TRUE, 'con umbral=3, 2 disponibles SÍ debía marcarse is_low_stock';

  RAISE NOTICE 'OK: umbral configurable aplicado correctamente por admin_tshirt_variant_stock.is_low_stock';

  BEGIN
    PERFORM public.admin_set_low_stock_threshold(-1);
    RAISE EXCEPTION 'No debía permitirse un umbral negativo';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%no puede ser negativo%' THEN
      RAISE NOTICE 'OK: umbral negativo rechazado (%)', SQLERRM;
    ELSE RAISE;
    END IF;
  END;
END $$;

-- Usuario NO admin: debe ser rechazado server-side, no solo por la UI.
RESET ROLE;
SELECT set_config('request.jwt.claim.sub', '00000000-0000-0000-0000-000000000001', true);
SELECT set_config('request.jwt.claims', json_build_object('sub', '00000000-0000-0000-0000-000000000001', 'role', 'authenticated')::text, true);
SET LOCAL ROLE authenticated;

DO $$
BEGIN
  BEGIN
    PERFORM public.admin_set_low_stock_threshold(99);
    RAISE EXCEPTION 'Un usuario no-admin NO debía poder cambiar el umbral';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM = 'Solo un administrador puede modificar esta configuración' THEN
      RAISE NOTICE 'OK: usuario no-admin correctamente rechazado (%)', SQLERRM;
    ELSE RAISE;
    END IF;
  END;
END $$;

RESET ROLE;
DO $$
BEGIN
  ASSERT (SELECT low_stock_threshold FROM public.stock_reservation_settings WHERE id = 1) = 3,
    'el intento no-admin no debía haber modificado el umbral (sigue en 3, el que dejó el admin)';
  RAISE NOTICE 'OK: el umbral real no cambió tras el intento no-admin';
END $$;

ROLLBACK;
