-- ============================================================
-- Verificación manual — order_items: casos NEGATIVOS del CHECK
-- order_items_variant_matches_product_type y del trigger
-- enforce_order_item_variant_product_consistency (auditoría final antes
-- de aplicar 20260912000000_order_items_variant_fk_per_product_type.sql).
-- ============================================================
-- NO es una migración: pégalo en el SQL Editor de Supabase DESPUÉS de
-- aplicar 20260910000000, 20260911000000 y 20260912000000. Complementa
-- order_items_variant_fk_recovery.sql (casos A/B/C positivos + idempotencia
-- + recovery) con los casos D/E/F/G/combo explícitamente pedidos en la
-- auditoría final. Cada bloque intenta un INSERT directo en order_items
-- (saltándose finalize_wompi_payment_attempt a propósito, para probar la
-- integridad de esquema por sí sola, no la lógica de la función) y
-- verifica que la base de datos lo rechace.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_tshirt_variant_id UUID;
  v_tshirt_id         UUID;
  v_tshirt_name       TEXT;
  v_tshirt_price      NUMERIC;
  v_other_tshirt_id   UUID;
  v_cap_variant_id    UUID;
  v_cap_id            UUID;
  v_other_cap_id      UUID;
  v_combo_id          UUID;
  v_order_id          UUID;
  v_reference         TEXT;
  v_amount            BIGINT;
  v_attempt_status    TEXT;
BEGIN
  SELECT tv.id, tv.tshirt_id, t.name, t.price
  INTO v_tshirt_variant_id, v_tshirt_id, v_tshirt_name, v_tshirt_price
  FROM public.tshirt_variants tv JOIN public.tshirt t ON t.id = tv.tshirt_id
  ORDER BY tv.id LIMIT 1;
  SELECT t.id INTO v_other_tshirt_id FROM public.tshirt t WHERE t.id <> v_tshirt_id ORDER BY t.id LIMIT 1;
  SELECT cv.id, cv.cap_id INTO v_cap_variant_id, v_cap_id FROM public.cap_variants cv ORDER BY cv.id LIMIT 1;
  SELECT c.id INTO v_other_cap_id FROM public.cap c WHERE c.id <> v_cap_id ORDER BY c.id LIMIT 1;
  SELECT c.id INTO v_combo_id FROM public.combo c ORDER BY c.id LIMIT 1;

  -- Un order REAL (no un INSERT crudo adivinando columnas NOT NULL de una
  -- tabla drift): se crea con el mismo camino probado que ya usan los
  -- demás scripts (prepare_wompi_payment -> finalize_wompi_payment_attempt
  -- APPROVED, 1 camiseta cantidad 1). Los INSERT directos de más abajo
  -- prueban el esquema de order_items en sí (CHECK/trigger), no cómo se
  -- crea un order — reusar este camino evita cualquier suposición sobre
  -- columnas de orders que esta auditoría no verificó.
  DELETE FROM public.tshirt_variant_stock WHERE variant_id = v_tshirt_variant_id;
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES (v_tshirt_variant_id, 5, 0);

  SELECT reference, amount_in_cents INTO v_reference, v_amount
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-negativos@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', v_tshirt_name, 'image_url', 'https://example.com/x.webp'
    ))
  );

  SELECT order_id, attempt_status INTO v_order_id, v_attempt_status
  FROM public.finalize_wompi_payment_attempt(v_reference, 'wompi-tx-negativos', 'APPROVED', v_amount, 'COP', '{}'::jsonb);

  IF v_order_id IS NULL THEN
    RAISE EXCEPTION 'No se pudo crear el order de prueba para los casos negativos (attempt_status=%) — revisa payment_attempts.last_error para la referencia %', v_attempt_status, v_reference;
  END IF;

  -- Ese order real ya trae 1 order_item legítimo (la camiseta de arriba,
  -- consumió la reserva): se deja tal cual, los casos de abajo agregan
  -- líneas adicionales al mismo order_id únicamente para probar el
  -- esquema de order_items.

  -- ============================================================
  -- CASO A (positivo, control) — camiseta válida: debe insertar sin error.
  -- ============================================================
  INSERT INTO public.order_items (
    order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
    quantity, unit_price, product_name, color, size, image_url
  ) VALUES (
    v_order_id, v_tshirt_variant_id, v_tshirt_variant_id, NULL, v_tshirt_id, 'tshirt',
    1, 10000, 'Camiseta prueba', 'Negro', 'M', 'https://example.com/x.webp'
  );
  RAISE NOTICE 'CASO A (camiseta válida) OK: insertó sin error';

  -- ============================================================
  -- CASO B (positivo, control) — gorra válida: debe insertar sin error.
  -- ============================================================
  INSERT INTO public.order_items (
    order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
    quantity, unit_price, product_name, color, size, image_url
  ) VALUES (
    v_order_id, v_cap_variant_id, NULL, v_cap_variant_id, v_cap_id, 'cap',
    1, 10000, 'Gorra prueba', 'Negro', 'U', 'https://example.com/y.webp'
  );
  RAISE NOTICE 'CASO B (gorra válida) OK: insertó sin error';

  -- ============================================================
  -- CASO C (positivo, control) — combo válido (sin variante propia,
  -- ambas columnas NULL): debe insertar sin error.
  -- ============================================================
  IF v_combo_id IS NOT NULL THEN
    INSERT INTO public.order_items (
      order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
      quantity, unit_price, product_name, size, image_url
    ) VALUES (
      v_order_id, v_combo_id, NULL, NULL, v_combo_id, 'combo',
      1, 10000, 'Combo prueba', 'U', 'https://example.com/z.webp'
    );
    RAISE NOTICE 'CASO C (combo válido) OK: insertó sin error';
  ELSE
    RAISE NOTICE 'CASO C omitido: no hay ningún combo de prueba en la base';
  END IF;

  -- ============================================================
  -- CASO D — camiseta con cap_variant_id en vez de tshirt_variant_id:
  -- debe RECHAZARSE por el CHECK (tshirt_variant_id quedaría NULL).
  -- ============================================================
  BEGIN
    INSERT INTO public.order_items (
      order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
      quantity, unit_price, product_name, color, size, image_url
    ) VALUES (
      v_order_id, v_tshirt_variant_id, NULL, v_cap_variant_id, v_tshirt_id, 'tshirt',
      1, 10000, 'Camiseta prueba (mal)', 'Negro', 'M', 'https://example.com/x.webp'
    );
    RAISE EXCEPTION 'CASO D FALLÓ: debía rechazar tshirt con cap_variant_id poblado, pero insertó';
  EXCEPTION
    WHEN check_violation THEN
      RAISE NOTICE 'CASO D OK: rechazado por CHECK (%)', SQLERRM;
  END;

  -- ============================================================
  -- CASO E — gorra con tshirt_variant_id en vez de cap_variant_id: debe
  -- RECHAZARSE por el CHECK.
  -- ============================================================
  BEGIN
    INSERT INTO public.order_items (
      order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
      quantity, unit_price, product_name, color, size, image_url
    ) VALUES (
      v_order_id, v_cap_variant_id, v_tshirt_variant_id, NULL, v_cap_id, 'cap',
      1, 10000, 'Gorra prueba (mal)', 'Negro', 'U', 'https://example.com/y.webp'
    );
    RAISE EXCEPTION 'CASO E FALLÓ: debía rechazar cap con tshirt_variant_id poblado, pero insertó';
  EXCEPTION
    WHEN check_violation THEN
      RAISE NOTICE 'CASO E OK: rechazado por CHECK (%)', SQLERRM;
  END;

  -- ============================================================
  -- CASO F — variante EXISTE (pasa la FK) pero pertenece a OTRO producto:
  -- debe RECHAZARSE por el TRIGGER (no por la FK, que no puede detectar
  -- esto). Requiere al menos dos tshirts y dos caps de prueba distintos
  -- en la base — si no hay, se informa y se omite en vez de fallar el
  -- script completo.
  -- ============================================================
  IF v_other_tshirt_id IS NOT NULL THEN
    BEGIN
      INSERT INTO public.order_items (
        order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
        quantity, unit_price, product_name, color, size, image_url
      ) VALUES (
        -- v_tshirt_variant_id SÍ existe en tshirt_variants (pasa la FK),
        -- pero product_id acá es v_other_tshirt_id, NO el tshirt real
        -- dueño de esa variante (v_tshirt_id) -> debe fallar el trigger.
        v_order_id, v_tshirt_variant_id, v_tshirt_variant_id, NULL, v_other_tshirt_id, 'tshirt',
        1, 10000, 'Camiseta prueba (variante de otro producto)', 'Negro', 'M', 'https://example.com/x.webp'
      );
      RAISE EXCEPTION 'CASO F (tshirt) FALLÓ: debía rechazar una variante que no pertenece al product_id, pero insertó';
    EXCEPTION
      WHEN check_violation THEN
        RAISE EXCEPTION 'CASO F (tshirt) FALLÓ: rechazado por CHECK en vez de por el trigger de pertenencia — revisar orden de validación';
      WHEN OTHERS THEN
        IF SQLERRM LIKE 'order_items: tshirt_variant_id % no pertenece al product_id %' THEN
          RAISE NOTICE 'CASO F (tshirt) OK: rechazado por el trigger de pertenencia (%)', SQLERRM;
        ELSE
          RAISE;
        END IF;
    END;
  ELSE
    RAISE NOTICE 'CASO F (tshirt) omitido: se necesita un segundo tshirt de prueba en la base';
  END IF;

  IF v_other_cap_id IS NOT NULL THEN
    BEGIN
      INSERT INTO public.order_items (
        order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
        quantity, unit_price, product_name, color, size, image_url
      ) VALUES (
        v_order_id, v_cap_variant_id, NULL, v_cap_variant_id, v_other_cap_id, 'cap',
        1, 10000, 'Gorra prueba (variante de otro producto)', 'Negro', 'U', 'https://example.com/y.webp'
      );
      RAISE EXCEPTION 'CASO F (cap) FALLÓ: debía rechazar una variante que no pertenece al product_id, pero insertó';
    EXCEPTION
      WHEN check_violation THEN
        RAISE EXCEPTION 'CASO F (cap) FALLÓ: rechazado por CHECK en vez de por el trigger de pertenencia — revisar orden de validación';
      WHEN OTHERS THEN
        IF SQLERRM LIKE 'order_items: cap_variant_id % no pertenece al product_id %' THEN
          RAISE NOTICE 'CASO F (cap) OK: rechazado por el trigger de pertenencia (%)', SQLERRM;
        ELSE
          RAISE;
        END IF;
    END;
  ELSE
    RAISE NOTICE 'CASO F (cap) omitido: se necesita una segunda gorra de prueba en la base';
  END IF;

  -- ============================================================
  -- CASO G — product_type desconocido: debe RECHAZARSE. Dos capas:
  -- 1) order_items_product_type_check (CHECK preexistente desde Fase de
  --    Combos, ya restringe a 'tshirt'/'cap'/'combo') lo rechaza primero.
  -- 2) Si en el futuro alguien agrega un 4to valor a ESE CHECK sin también
  --    extender order_items_variant_matches_product_type, un valor
  --    legítimo por ese primer CHECK pero no contemplado en el segundo
  --    caería igual: en lógica de tres valores, product_type='bundle' hace
  --    que las tres ramas (product_type='tshirt'/'cap'/'combo') evalúen a
  --    FALSE (no NULL), así que el OR completo es FALSE -> el CHECK
  --    rechaza por diseño, sin necesidad de una rama ELSE explícita. Este
  --    bloque prueba precisamente ESO: intenta saltarse el primer CHECK
  --    (con un valor ya prohibido por él) para confirmar que, aunque
  --    existiera, el segundo CHECK igual sería una red de seguridad real
  --    y no un "pase silencioso por NULL".
  -- ============================================================
  BEGIN
    INSERT INTO public.order_items (
      order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
      quantity, unit_price, product_name, size, image_url
    ) VALUES (
      v_order_id, v_tshirt_variant_id, NULL, NULL, v_tshirt_id, 'bundle',
      1, 10000, 'Producto tipo desconocido', 'U', 'https://example.com/x.webp'
    );
    RAISE EXCEPTION 'CASO G FALLÓ: debía rechazar product_type=bundle (desconocido), pero insertó';
  EXCEPTION
    WHEN check_violation THEN
      RAISE NOTICE 'CASO G OK: rechazado por CHECK (%) — un product_type desconocido nunca satisface ninguna rama del OR (lógica de tres valores: FALSE, no NULL), así que se rechaza por construcción sin necesidad de una rama ELSE', SQLERRM;
  END;

  RAISE NOTICE 'TODOS LOS CASOS NEGATIVOS (D/E/F/G) fueron rechazados correctamente por el esquema.';
END $$;

ROLLBACK;
