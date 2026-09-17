-- ============================================================
-- Verificación manual — Regresión: promociones "todas las camisetas /
-- todas las gorras" SIN targets manuales en prepare_wompi_payment
-- ============================================================
-- NO es una migración: pégalo en el SQL Editor de Supabase DESPUÉS de
-- aplicar, en orden, las migraciones pendientes hasta:
--   20261016000000_promotion_all_combos_flag.sql
--   20261017000000_prepare_wompi_payment_all_flags_join_fix.sql
--
-- Mismo criterio que combo_dynamic_stock_tests.sql: NO hay pgTAP ni
-- Supabase local en este repo — vitest solo cubre wrappers TypeScript
-- (checkout_order.test.ts mockea callPrepareWompiPaymentRpc, nunca invoca
-- la función SQL real), así que este es el único mecanismo de regresión
-- para el bug corregido. Todo el script corre dentro de UNA transacción
-- que termina en ROLLBACK: no deja ningún dato nuevo ni modifica stock/
-- promociones reales, sin importar cuántas veces se ejecute.
--
-- Bug que este script previene que regrese (ver cabecera de
-- 20261017000000_prepare_wompi_payment_all_flags_join_fix.sql para el
-- detalle completo): las ramas tshirt/cap de prepare_wompi_payment
-- calculaban el descuento con
--   FROM promotion_products pp JOIN promotions pr ON pr.id = pp.promotion_id
-- (INNER JOIN) — una promoción con applies_to_all_tshirts/applies_to_all_caps
-- = true y CERO filas en promotion_products (el caso normal de marcar
-- "Aplicar a todas las camisetas/gorras" sin agregar ningún otro target)
-- quedaba excluida del JOIN por completo y el checkout real no aplicaba el
-- descuento, aunque la tienda sí lo mostrara. El fix reescribe esas 2
-- consultas partiendo de `FROM promotions pr` con un EXISTS correlacionado
-- para el targeting directo/heredado (mismo patrón que ya usaba la rama
-- combo desde 20261016000000).
--
-- Requisito para que este script corra: el catálogo debe tener al menos 2
-- camisetas visibles con categoría activa y variante disponible, y al menos
-- 1 gorra visible con variante disponible. Reutiliza ese catálogo existente
-- (nunca inventa productos desde cero, mismo criterio que
-- combo_dynamic_stock_tests.sql) — solo crea sus propias promociones de
-- prueba y fija el stock de las variantes reutilizadas a un valor conocido.
--
-- IMPORTANTE: este script neutraliza TEMPORALMENTE (solo dentro de esta
-- transacción, revertido por el ROLLBACK final) todas las promociones
-- reales existentes (`UPDATE promotions SET active = false`) para que
-- ninguna promoción de producción interfiera con las aserciones de
-- "sin descuento esperado". No afecta datos reales fuera de esta
-- transacción.
-- ============================================================

BEGIN;

DO $$
DECLARE
  v_tshirt_id           UUID;
  v_tshirt_price          NUMERIC;
  v_tshirt_variant_id       UUID;
  v_tshirt2_id                UUID;
  v_tshirt2_price               NUMERIC;
  v_tshirt2_variant_id            UUID;
  v_cap_id                          UUID;
  v_cap_price                         NUMERIC;
  v_cap_variant_id                      UUID;

  v_promo_id        UUID;
  v_reference       TEXT;
  v_amount          BIGINT;
  v_attempt_id       UUID;
  v_discount           NUMERIC;
  v_subtotal             NUMERIC;
  v_expected_discount      NUMERIC;
BEGIN
  -- ============================================================
  -- 0. SETUP — fixtures sobre catálogo existente
  -- ============================================================

  -- Neutraliza cualquier promoción real ya existente (activa o no) para
  -- que este script sea 100% determinístico sin importar qué haya en la
  -- base — revertido por el ROLLBACK final, nunca toca datos fuera de esta
  -- transacción.
  UPDATE public.promotions SET active = false;

  -- Camiseta A: visible, con categoría activa y variante disponible —
  -- misma regla de "comprabilidad" que valida prepare_wompi_payment.
  SELECT t.id, t.price, tv.id
  INTO v_tshirt_id, v_tshirt_price, v_tshirt_variant_id
  FROM public.tshirt t
  JOIN public.tshirt_variants tv ON tv.tshirt_id = t.id AND tv.available
  JOIN public.tshirt_categories tc ON tc.tshirt_id = t.id
  JOIN public.categories c ON c.id = tc.category_id AND c.active
  WHERE t.is_visible
  LIMIT 1;

  IF v_tshirt_id IS NULL THEN
    RAISE EXCEPTION 'SETUP: no se encontró ninguna camiseta visible/comprable en el catálogo';
  END IF;

  -- Camiseta B: distinta de A, mismo criterio — usada para probar que un
  -- producto NO cubierto por un target manual no recibe descuento.
  SELECT t.id, t.price, tv.id
  INTO v_tshirt2_id, v_tshirt2_price, v_tshirt2_variant_id
  FROM public.tshirt t
  JOIN public.tshirt_variants tv ON tv.tshirt_id = t.id AND tv.available
  JOIN public.tshirt_categories tc ON tc.tshirt_id = t.id
  JOIN public.categories c ON c.id = tc.category_id AND c.active
  WHERE t.is_visible AND t.id <> v_tshirt_id
  LIMIT 1;

  IF v_tshirt2_id IS NULL THEN
    RAISE EXCEPTION 'SETUP: se necesita una SEGUNDA camiseta visible/comprable distinta de % — el catálogo de prueba no tiene suficientes', v_tshirt_id;
  END IF;

  -- Gorra: visible, con variante disponible.
  SELECT c.id, c.price, cv.id
  INTO v_cap_id, v_cap_price, v_cap_variant_id
  FROM public.cap c
  JOIN public.cap_variants cv ON cv.cap_id = c.id AND cv.available
  WHERE c.is_visible
  LIMIT 1;

  IF v_cap_id IS NULL THEN
    RAISE EXCEPTION 'SETUP: no se encontró ninguna gorra visible/comprable en el catálogo';
  END IF;

  -- Stock de prueba conocido (10 disponibles, nada reservado) para las 3
  -- variantes reutilizadas — nunca se agota con las compras de 1 unidad de
  -- este script.
  DELETE FROM public.tshirt_variant_stock WHERE variant_id IN (v_tshirt_variant_id, v_tshirt2_variant_id);
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved) VALUES
    (v_tshirt_variant_id, 10, 0),
    (v_tshirt2_variant_id, 10, 0);

  DELETE FROM public.cap_variant_stock WHERE variant_id = v_cap_variant_id;
  INSERT INTO public.cap_variant_stock (variant_id, on_hand, reserved) VALUES (v_cap_variant_id, 10, 0);

  RAISE NOTICE 'SETUP OK — tshirt_A=%(precio %) tshirt_B=%(precio %) cap=%(precio %)',
    v_tshirt_id, v_tshirt_price, v_tshirt2_id, v_tshirt2_price, v_cap_id, v_cap_price;


  -- ============================================================
  -- 1. "Aplicar a todas las camisetas" SIN ningún target manual
  --    -> DEBE descontar en el checkout real (regresión principal del bug)
  -- ============================================================
  INSERT INTO public.promotions (name, discount_type, discount_value, active, applies_to_all_tshirts)
  VALUES ('TEST regresión — todas las camisetas', 'percentage', 50, true, true)
  RETURNING id INTO v_promo_id;

  -- Confirma que, en efecto, no quedó NINGUNA fila de target manual para
  -- esta promoción (el escenario exacto que el INNER JOIN excluía).
  IF EXISTS (SELECT 1 FROM public.promotion_products WHERE promotion_id = v_promo_id) THEN
    RAISE EXCEPTION 'TEST 1 SETUP FALLÓ: la promoción de prueba no debería tener ninguna fila en promotion_products';
  END IF;

  SELECT p.reference, p.amount_in_cents, p.attempt_id
  INTO v_reference, v_amount, v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-promo-all-flags@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', 'Camiseta prueba (todas)',
      'image_url', 'https://example.com/tshirt.webp'
    ))
  ) p;

  SELECT (pa.checkout_payload->>'discount')::numeric, (pa.checkout_payload->>'subtotal')::numeric
  INTO v_discount, v_subtotal
  FROM public.payment_attempts pa
  WHERE pa.id = v_attempt_id;

  -- checkout_payload.discount es el MONTO descontado (base - final), no el
  -- precio final — ver orders.discount: "Monto de descuento realmente
  -- aplicado" (20260726150000_checkout_database_refactor.sql). 50% de
  -- v_tshirt_price, nunca "precio - 50%".
  v_expected_discount := v_tshirt_price * 50 / 100.0;

  IF v_subtotal IS DISTINCT FROM v_tshirt_price THEN
    RAISE EXCEPTION 'TEST 1 FALLÓ: subtotal esperado %, obtuvo %', v_tshirt_price, v_subtotal;
  END IF;

  IF v_discount IS DISTINCT FROM v_expected_discount THEN
    RAISE EXCEPTION 'TEST 1 FALLÓ (regresión del bug): "todas las camisetas" sin target manual esperaba discount=% (50%% de %), obtuvo % — la promoción está siendo excluida del cálculo en prepare_wompi_payment',
      v_expected_discount, v_tshirt_price, v_discount;
  END IF;

  RAISE NOTICE 'TEST 1 OK — "todas las camisetas" sin target manual descontó % sobre %', v_discount, v_tshirt_price;

  -- Limpieza antes del siguiente test: esta promoción es "todas las
  -- camisetas", así que si sigue activa contaminaría TEST 3/4/5.
  DELETE FROM public.promotions WHERE id = v_promo_id;


  -- ============================================================
  -- 2. "Aplicar a todas las gorras" SIN ningún target manual
  --    -> DEBE descontar en el checkout real (regresión principal del bug)
  -- ============================================================
  INSERT INTO public.promotions (name, discount_type, discount_value, active, applies_to_all_caps)
  VALUES ('TEST regresión — todas las gorras', 'percentage', 30, true, true)
  RETURNING id INTO v_promo_id;

  IF EXISTS (SELECT 1 FROM public.promotion_products WHERE promotion_id = v_promo_id) THEN
    RAISE EXCEPTION 'TEST 2 SETUP FALLÓ: la promoción de prueba no debería tener ninguna fila en promotion_products';
  END IF;

  SELECT p.reference, p.amount_in_cents, p.attempt_id
  INTO v_reference, v_amount, v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-promo-all-flags@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_cap_variant_id, 'product_id', v_cap_id, 'product_type', 'cap',
      'quantity', 1, 'unit_price', v_cap_price, 'product_name', 'Gorra prueba (todas)',
      'image_url', 'https://example.com/cap.webp'
    ))
  ) p;

  SELECT (pa.checkout_payload->>'discount')::numeric
  INTO v_discount
  FROM public.payment_attempts pa
  WHERE pa.id = v_attempt_id;

  -- checkout_payload.discount = monto descontado (ver nota del TEST 1).
  v_expected_discount := v_cap_price * 30 / 100.0;

  IF v_discount IS DISTINCT FROM v_expected_discount THEN
    RAISE EXCEPTION 'TEST 2 FALLÓ (regresión del bug): "todas las gorras" sin target manual esperaba discount=% (30%% de %), obtuvo % — la promoción está siendo excluida del cálculo en prepare_wompi_payment',
      v_expected_discount, v_cap_price, v_discount;
  END IF;

  RAISE NOTICE 'TEST 2 OK — "todas las gorras" sin target manual descontó % sobre %', v_discount, v_cap_price;

  DELETE FROM public.promotions WHERE id = v_promo_id;


  -- ============================================================
  -- 3. Target manual: SOLO el producto seleccionado recibe descuento
  --    (comportamiento ya existente — debe seguir intacto)
  -- ============================================================
  INSERT INTO public.promotions (name, discount_type, discount_value, active, applies_to_all_tshirts)
  VALUES ('TEST regresión — target manual', 'percentage', 25, true, false)
  RETURNING id INTO v_promo_id;

  INSERT INTO public.promotion_products (promotion_id, tshirt_id) VALUES (v_promo_id, v_tshirt_id);

  -- 3a. La camiseta A (con target manual) SÍ recibe el descuento.
  SELECT p.attempt_id INTO v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-promo-all-flags@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', 'Camiseta prueba (target manual)',
      'image_url', 'https://example.com/tshirt.webp'
    ))
  ) p;

  SELECT (pa.checkout_payload->>'discount')::numeric INTO v_discount FROM public.payment_attempts pa WHERE pa.id = v_attempt_id;
  -- checkout_payload.discount = monto descontado (ver nota del TEST 1).
  v_expected_discount := v_tshirt_price * 25 / 100.0;

  IF v_discount IS DISTINCT FROM v_expected_discount THEN
    RAISE EXCEPTION 'TEST 3a FALLÓ: camiseta con target manual esperaba discount=%, obtuvo %', v_expected_discount, v_discount;
  END IF;

  -- 3b. La camiseta B (SIN target manual, misma promoción sin bandera
  -- "todas") NO recibe ningún descuento — producto no elegible.
  SELECT p.attempt_id INTO v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-promo-all-flags@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_tshirt2_variant_id, 'product_id', v_tshirt2_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt2_price, 'product_name', 'Camiseta prueba (no elegible)',
      'image_url', 'https://example.com/tshirt.webp'
    ))
  ) p;

  SELECT (pa.checkout_payload->>'discount')::numeric INTO v_discount FROM public.payment_attempts pa WHERE pa.id = v_attempt_id;

  IF v_discount IS DISTINCT FROM 0::numeric THEN
    RAISE EXCEPTION 'TEST 3b FALLÓ: camiseta NO cubierta por el target manual no debería tener descuento, obtuvo %', v_discount;
  END IF;

  RAISE NOTICE 'TEST 3 OK — target manual descuenta SOLO el producto seleccionado (A: %, B: sin descuento)', v_expected_discount;

  DELETE FROM public.promotion_products WHERE promotion_id = v_promo_id;
  DELETE FROM public.promotions WHERE id = v_promo_id;


  -- ============================================================
  -- 4. Bandera "todas" + una fila manual redundante del mismo tipo
  --    -> el descuento NO se duplica (una sola promoción, un solo MIN)
  -- ============================================================
  INSERT INTO public.promotions (name, discount_type, discount_value, active, applies_to_all_tshirts)
  VALUES ('TEST regresión — todas + target redundante', 'percentage', 40, true, true)
  RETURNING id INTO v_promo_id;

  -- Fila manual redundante para la MISMA camiseta (estado que la capa de
  -- aplicación normalmente no produce — activar "todas" vacía la selección
  -- manual, ver setPromotionApplyAllFlags — pero el esquema no lo prohíbe;
  -- prueba defensiva de que el cálculo no dependa de cuántas condiciones
  -- del OR matchean).
  INSERT INTO public.promotion_products (promotion_id, tshirt_id) VALUES (v_promo_id, v_tshirt_id);

  SELECT p.attempt_id INTO v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-promo-all-flags@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', 'Camiseta prueba (todas + redundante)',
      'image_url', 'https://example.com/tshirt.webp'
    ))
  ) p;

  SELECT (pa.checkout_payload->>'discount')::numeric INTO v_discount FROM public.payment_attempts pa WHERE pa.id = v_attempt_id;
  -- checkout_payload.discount = monto descontado (ver nota del TEST 1).
  v_expected_discount := v_tshirt_price * 40 / 100.0;

  IF v_discount IS DISTINCT FROM v_expected_discount THEN
    RAISE EXCEPTION 'TEST 4 FALLÓ: esperaba un único descuento de % (nunca duplicado), obtuvo %', v_expected_discount, v_discount;
  END IF;

  RAISE NOTICE 'TEST 4 OK — bandera "todas" + target redundante del mismo tipo no duplica el descuento (%)', v_discount;

  DELETE FROM public.promotion_products WHERE promotion_id = v_promo_id;
  DELETE FROM public.promotions WHERE id = v_promo_id;


  -- ============================================================
  -- 5. Sin ninguna promoción activa -> el checkout sigue funcionando
  --    exactamente igual (precio base, sin descuento)
  -- ============================================================
  IF EXISTS (SELECT 1 FROM public.promotions WHERE active) THEN
    RAISE EXCEPTION 'TEST 5 SETUP FALLÓ: no debería quedar ninguna promoción activa en este punto del script';
  END IF;

  SELECT p.attempt_id INTO v_attempt_id
  FROM public.prepare_wompi_payment(
    'Cliente Prueba', 'CC', '123456789', 'Antioquia', 'Medellín', 'Calle falsa 123', 'El Poblado', NULL, NULL, '3001234567',
    'Cliente Prueba', 'verificacion-promo-all-flags@example.com', '123456789', '3001234567',
    jsonb_build_array(jsonb_build_object(
      'variant_id', v_tshirt_variant_id, 'product_id', v_tshirt_id, 'product_type', 'tshirt',
      'quantity', 1, 'unit_price', v_tshirt_price, 'product_name', 'Camiseta prueba (sin promoción)',
      'image_url', 'https://example.com/tshirt.webp'
    ))
  ) p;

  SELECT (pa.checkout_payload->>'discount')::numeric, (pa.checkout_payload->>'subtotal')::numeric
  INTO v_discount, v_subtotal
  FROM public.payment_attempts pa
  WHERE pa.id = v_attempt_id;

  IF v_discount IS DISTINCT FROM 0::numeric OR v_subtotal IS DISTINCT FROM v_tshirt_price THEN
    RAISE EXCEPTION 'TEST 5 FALLÓ: sin promociones esperaba discount=0 y subtotal=% (precio base), obtuvo discount=% subtotal=%', v_tshirt_price, v_discount, v_subtotal;
  END IF;

  RAISE NOTICE 'TEST 5 OK — sin ninguna promoción activa, el checkout cobra el precio base sin descuento';


  RAISE NOTICE '============================================================';
  RAISE NOTICE 'TODOS LOS TESTS DE REGRESIÓN (applies_to_all_* sin target manual) PASARON';
  RAISE NOTICE '============================================================';
END $$;

ROLLBACK;
