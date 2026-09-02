-- ============================================================
-- VERIFICACIÓN MANUAL — SEGURIDAD FASE 2 (M5, y notas de M1/M2/M3)
-- ============================================================
-- Ejecutar en el SQL Editor de Supabase DESPUÉS de aplicar:
--   20261013000400_security_phase2_m5_prepare_wompi_payment_guards.sql
--
-- M1/M2/M3 no cambian el esquema (masking server-side en TS, saneo de
-- término de búsqueda en TS) — se verifican desde la app (ver el informe).
-- Este archivo cubre M5, que sí toca prepare_wompi_payment.
--
-- El bloque funcional va envuelto en BEGIN ... ROLLBACK: no persiste nada.
-- ============================================================


-- ============================================================
-- M5 — prepare_wompi_payment conserva EXACTAMENTE la firma y no perdió
--      ninguna sentencia del cálculo de precio/promos/envío/cupón.
-- ============================================================
DO $$
DECLARE
  v_args TEXT;
BEGIN
  SELECT pg_get_function_identity_arguments(p.oid) INTO v_args
  FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
  WHERE n.nspname = 'public' AND p.proname = 'prepare_wompi_payment';

  ASSERT v_args LIKE '%p_items jsonb%' AND v_args LIKE '%p_discount_code text%',
    format('M5 FALLA: la firma de prepare_wompi_payment cambió -> %s', v_args);

  -- Las guardas añadidas deben estar presentes en el cuerpo.
  ASSERT (SELECT prosrc FROM pg_proc WHERE proname = 'prepare_wompi_payment') LIKE '%v_item_quantity > 100%',
    'M5 FALLA: no está la guarda de cantidad por línea (> 100)';
  ASSERT (SELECT prosrc FROM pg_proc WHERE proname = 'prepare_wompi_payment') LIKE '%jsonb_array_length(p_items) > 50%',
    'M5 FALLA: no está la guarda de número de líneas (> 50)';
  ASSERT (SELECT prosrc FROM pg_proc WHERE proname = 'prepare_wompi_payment') LIKE '%AND is_visible%',
    'M5 FALLA: no están las guardas de is_visible';
  ASSERT (SELECT prosrc FROM pg_proc WHERE proname = 'prepare_wompi_payment') LIKE '%AND available%',
    'M5 FALLA: no están las guardas de variante available';
  -- El cálculo de precio/promos/envío sigue ahí (muestras).
  ASSERT (SELECT prosrc FROM pg_proc WHERE proname = 'prepare_wompi_payment') LIKE '%evaluate_discount_code%',
    'M5 FALLA: se perdió la verificación de cupón';
  ASSERT (SELECT prosrc FROM pg_proc WHERE proname = 'prepare_wompi_payment') LIKE '%shipping_free_cities%',
    'M5 FALLA: se perdió el cálculo de envío';
  ASSERT (SELECT prosrc FROM pg_proc WHERE proname = 'prepare_wompi_payment') LIKE '%reserve_tshirt_variant_stock%',
    'M5 FALLA: se perdió la reserva de stock';

  RAISE NOTICE 'M5 OK: prepare_wompi_payment con guardas de comprabilidad/cantidad y el resto del cuerpo intacto.';
END $$;


-- ============================================================
-- M5 — prueba funcional (requiere una camiseta VISIBLE con categoría activa
-- y variante available, y otra camiseta OCULTA — o se omite).
-- Todo se revierte con ROLLBACK.
-- ============================================================
BEGIN;
DO $$
DECLARE
  v_tshirt_ok      UUID;
  v_variant_ok     UUID;
  v_tshirt_hidden  UUID;
  v_variant_hidden UUID;
  v_items          JSONB;
  v_ok             BOOLEAN;
BEGIN
  -- Camiseta comprable: is_visible, con categoría activa, con variante available.
  SELECT t.id, tv.id INTO v_tshirt_ok, v_variant_ok
  FROM public.tshirt t
  JOIN public.tshirt_variants tv ON tv.tshirt_id = t.id AND tv.available
  JOIN public.tshirt_categories tc ON tc.tshirt_id = t.id
  JOIN public.categories c ON c.id = tc.category_id AND c.active
  WHERE t.is_visible
  LIMIT 1;

  IF v_tshirt_ok IS NULL THEN
    RAISE NOTICE 'M5 (funcional): OMITIDA — no hay ninguna camiseta comprable en la BD.';
    RETURN;
  END IF;

  -- 1) Cantidad excesiva -> debe fallar ANTES de reservar nada.
  BEGIN
    PERFORM public.prepare_wompi_payment(
      'R','CC','1','Antioquia','Medellín','Calle 1','Centro',NULL,NULL,'3000000000',
      'Test','verif-m5@example.com','1','3000000000',
      jsonb_build_array(jsonb_build_object(
        'product_id', v_tshirt_ok, 'product_type', 'tshirt', 'variant_id', v_variant_ok,
        'quantity', 999999, 'product_name', 'X', 'image_url', ''
      )),
      NULL
    );
    RAISE EXCEPTION 'M5 FALLA: cantidad 999999 fue aceptada';
  EXCEPTION WHEN OTHERS THEN
    IF SQLERRM LIKE '%máximo permitido%' THEN
      RAISE NOTICE 'M5 OK: cantidad excesiva rechazada (%).', SQLERRM;
    ELSE
      RAISE EXCEPTION 'M5 FALLA: cantidad excesiva rechazada por el motivo equivocado: %', SQLERRM;
    END IF;
  END;

  -- 2) Producto OCULTO -> debe fallar "ya no está disponible".
  SELECT t.id, tv.id INTO v_tshirt_hidden, v_variant_hidden
  FROM public.tshirt t
  JOIN public.tshirt_variants tv ON tv.tshirt_id = t.id
  WHERE NOT t.is_visible
  LIMIT 1;

  IF v_tshirt_hidden IS NOT NULL THEN
    BEGIN
      PERFORM public.prepare_wompi_payment(
        'R','CC','1','Antioquia','Medellín','Calle 1','Centro',NULL,NULL,'3000000000',
        'Test','verif-m5@example.com','1','3000000000',
        jsonb_build_array(jsonb_build_object(
          'product_id', v_tshirt_hidden, 'product_type', 'tshirt', 'variant_id', v_variant_hidden,
          'quantity', 1, 'product_name', 'X', 'image_url', ''
        )),
        NULL
      );
      RAISE EXCEPTION 'M5 FALLA: se pudo iniciar el pago de un producto OCULTO';
    EXCEPTION WHEN OTHERS THEN
      IF SQLERRM LIKE '%ya no está disponible%' THEN
        RAISE NOTICE 'M5 OK: producto oculto rechazado (%).', SQLERRM;
      ELSE
        RAISE EXCEPTION 'M5 FALLA: producto oculto rechazado por el motivo equivocado: %', SQLERRM;
      END IF;
    END;
  ELSE
    RAISE NOTICE 'M5 (funcional): sin camiseta oculta en la BD para probar el rechazo por visibilidad.';
  END IF;

  -- 3) Camino feliz (cantidad válida, producto comprable) -> NO debe lanzar.
  BEGIN
    PERFORM public.prepare_wompi_payment(
      'R','CC','1','Antioquia','Medellín','Calle 1','Centro',NULL,NULL,'3000000000',
      'Test','verif-m5-ok@example.com','1','3000000000',
      jsonb_build_array(jsonb_build_object(
        'product_id', v_tshirt_ok, 'product_type', 'tshirt', 'variant_id', v_variant_ok,
        'quantity', 1, 'product_name', 'X', 'image_url', ''
      )),
      NULL
    );
    RAISE NOTICE 'M5 OK: camino feliz (producto comprable, cantidad 1) sigue funcionando.';
  EXCEPTION WHEN OTHERS THEN
    RAISE EXCEPTION 'M5 FALLA: el camino feliz se rompió: %', SQLERRM;
  END;
END $$;
ROLLBACK;
