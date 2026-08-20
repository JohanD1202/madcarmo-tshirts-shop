-- ============================================================
-- Migration: order_items admite variant_id con integridad referencial real
-- para tshirt Y cap (causa raíz confirmada del "Wompi aprueba pero el
-- pedido de gorra no se crea")
-- ============================================================
-- Contexto — CAUSA RAÍZ CONFIRMADA (con evidencia real, no auditoría
-- estática):
--   order_items tiene, desde antes de que este proyecto tuviera
--   migraciones versionadas (tabla drift, igual que tshirt_variants), una
--   FK real:
--
--     order_items_variant_id_fkey: variant_id -> tshirt_variants(id)
--
--   NINGUNA migración de las Fases 1-4A la tocó nunca. La migración de
--   Gorras (20260828000005_checkout_support_cap_product_type.sql) y la de
--   Combos (20260902000000_checkout_support_combo_product_type.sql)
--   asumieron por error, en su propio comentario de cabecera, que
--   "product_id/variant_id siguen siendo referencias blandas, sin FK" —
--   eso es cierto para product_id (su FK sí se eliminó explícitamente en
--   20260828000004_order_items_product_type.sql) pero NUNCA fue cierto
--   para variant_id. Esa suposición nunca se verificó contra el esquema
--   real hasta ahora.
--
--   Resultado en producción: finalize_wompi_payment_attempt llega sin
--   problema hasta el INSERT de order_items para una línea de gorra (o de
--   combo — el mismo defecto aplica, ver más abajo) y ahí revienta con
--
--     [23503] insert or update on table "order_items" violates foreign
--     key constraint "order_items_variant_id_fkey"
--     Key (variant_id)=(...) is not present in table "tshirt_variants"
--
--   porque para una gorra variant_id es un cap_variants.id (nunca va a
--   existir en tshirt_variants), y para un combo variant_id es el propio
--   combo.id (tampoco existe ahí). Esto confirma y reemplaza la hipótesis
--   de la auditoría anterior (20260910000000/20260911000000): esas dos
--   migraciones siguen siendo correctas y necesarias (diagnóstico +
--   recuperación segura), pero NO eran la causa raíz — esta FK sí lo es.
--
-- Arquitectura elegida (evaluada contra las alternativas antes de
-- escribir una sola línea de DDL):
--   1. Descartada: "FK polimórfica" (variant_id -> una tabla u otra según
--      product_type) — Postgres no puede expresar eso con una FK simple,
--      exactamente como advierte el pedido que originó esta migración.
--   2. Descartada: renombrar variant_id a tshirt_variant_id y agregar
--      cap_variant_id — audité TODO el código TypeScript/SQL que lee
--      order_items.variant_id (ver lista abajo) y NINGÚN camino vivo lo
--      lee jamás (solo se escribe). Renombrar sería un cambio con blast
--      radius innecesario para el único consumidor real, sin ningún
--      beneficio adicional sobre la opción 3.
--   3. ELEGIDA: agregar DOS columnas nuevas, nullable, con FK real cada
--      una (tshirt_variant_id -> tshirt_variants, cap_variant_id ->
--      cap_variants), un CHECK que obliga a que exactamente la que
--      corresponda a product_type esté poblada (nunca ambas, nunca
--      ninguna cuando aplica), y un trigger que además valida que esa
--      variante pertenezca realmente al product_id de la línea (no basta
--      con que el UUID exista, como pidió la especificación). La columna
--      `variant_id` ORIGINAL se conserva intacta (mismos datos, mismo
--      NOT NULL) pero pierde su FK incorrecta — pasa a ser una columna de
--      auditoría/histórico "tal cual se guardó siempre", exactamente el
--      mismo criterio que ya usa product_id (referencia blanda). No se
--      borra ni se renombra ninguna columna: cero riesgo para cualquier
--      código que hoy dependa de su forma o su tipo.
--
--   Auditoría de TODO lo que lee/escribe order_items.variant_id antes de
--   decidir (requisito explícito de la especificación):
--     - Escritores reales: finalize_wompi_payment_attempt (el único
--       camino vivo del checkout) — se actualiza en esta migración.
--     - Escritor MUERTO (nunca invocado desde TypeScript, confirmado con
--       `grep -rn "create_checkout_order" --include=*.ts` en toda la
--       app: cero `.rpc('create_checkout_order', ...)`, solo comentarios
--       históricos): create_checkout_order — NO se toca (fuera de
--       alcance, función muerta documentada como tal desde
--       20260825010000_wompi_payment_rpcs.sql). Si alguna vez se
--       invocara por error, el nuevo CHECK la haría fallar para
--       product_type='tshirt' (no popula tshirt_variant_id) — aceptable:
--       ya bypassea reservas de stock, invocarla sería un bug en sí
--       mismo, no algo que esta migración deba seguir soportando.
--     - Lectores: NINGUNO en código TypeScript vivo (types/database.ts
--       solo declara el tipo, checkout_order_repository.ts/
--       orders_service.ts/order_notifications_service.ts seleccionan
--       columnas explícitas de order_items y ninguna lista incluye
--       variant_id). Ninguna otra función SQL viva lo lee tampoco.
--     - product_type='combo': variant_id ahí es el propio combo.id (ver
--       20260902000000_checkout_support_combo_product_type.sql, "un
--       Combo no tiene tabla de variantes propia... variant_id para una
--       línea de Combo es directamente el propio combo.id") — ni
--       tshirt_variant_id ni cap_variant_id aplican, ambas quedan NULL
--       para esas líneas (contemplado explícitamente en el CHECK y en el
--       trigger de esta migración).
--
-- Alcance:
--   1. order_items: se elimina (búsqueda dinámica por columna, mismo
--      mecanismo ya usado en este proyecto para constraints de tablas
--      drift) la FK incorrecta variant_id -> tshirt_variants.
--   2. order_items gana tshirt_variant_id / cap_variant_id (nullable,
--      cada una con FK real a su tabla). Backfill de las filas
--      existentes desde variant_id + product_type (ver bloque de
--      verificación de huérfanos antes de aplicar el CHECK).
--   3. CHECK order_items_variant_matches_product_type: exactamente la
--      columna que corresponde a product_type está poblada; para
--      'combo', ninguna de las dos.
--   4. Trigger order_items_enforce_variant_product_consistency (BEFORE
--      INSERT únicamente — esta tabla es un snapshot congelado al
--      comprar, nunca se vuelve a tocar después salvo por un UPDATE
--      administrativo que desvincule product_id, que no debe bloquearse
--      por esto): valida que la variante realmente pertenezca al
--      product_id de la línea (tshirt_variants.tshirt_id / cap_variants.cap_id),
--      no solo que exista.
--   5. Índices sobre las dos columnas nuevas (mismo criterio que el
--      índice ya existente de product_id).
--   6. finalize_wompi_payment_attempt (CREATE OR REPLACE, misma firma):
--      el INSERT de order_items ahora también puebla
--      tshirt_variant_id/cap_variant_id según product_type. Ningún otro
--      cambio de lógica — idempotencia, DECLINED/VOIDED/ERROR/
--      stock_conflict/APPROVED y la recuperación de 20260911000000 se
--      preservan exactamente igual.
--
-- Seguridad de la migración sobre datos reales (requisito explícito):
--   - No se borra ninguna fila ni columna.
--   - El backfill se verifica ANTES de imponer el CHECK: si existiera
--     algún order_item 'tshirt' cuyo variant_id ya no exista en
--     tshirt_variants (huérfano real, variante borrada después de la
--     compra), el backfill lo deja con tshirt_variant_id NULL a propósito
--     (no puede satisfacer una FK real hacia una fila que no existe) y
--     esta migración ABORTA con RAISE EXCEPTION listando cuántas filas
--     así hay, en vez de aplicar un CHECK que esas filas no podrían
--     cumplir — mismo criterio que el resto del proyecto: fallar fuerte y
--     explicable en vez de dejar datos silenciosamente inconsistentes.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. Elimina la FK incorrecta de order_items.variant_id
-- ============================================================
DO $$
DECLARE
  r RECORD;
  col_attnum SMALLINT;
BEGIN
  SELECT attnum INTO col_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.order_items'::regclass AND attname = 'variant_id' AND NOT attisdropped;

  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.order_items'::regclass
      AND con.contype = 'f'
      AND col_attnum = ANY (con.conkey)
  LOOP
    EXECUTE format('ALTER TABLE public.order_items DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

COMMENT ON COLUMN public.order_items.variant_id IS 'Histórico/auditoría: id de la variante tal como se guardó siempre (tshirt_variants.id, cap_variants.id, o combo.id para líneas de combo). Ya NO tiene FK (la tenía, incorrectamente, solo hacia tshirt_variants — ver 20260912000000_order_items_variant_fk_per_product_type.sql): referencia blanda, mismo criterio que product_id. La integridad referencial real vive en tshirt_variant_id/cap_variant_id.';


-- ============================================================
-- 2. Columnas nuevas con FK real, una por tipo de producto con variante
-- propia (combo no tiene tabla de variantes, ver cabecera)
-- ============================================================
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS tshirt_variant_id UUID REFERENCES public.tshirt_variants(id),
  ADD COLUMN IF NOT EXISTS cap_variant_id    UUID REFERENCES public.cap_variants(id);

COMMENT ON COLUMN public.order_items.tshirt_variant_id IS 'Variante de camiseta comprada, con FK real a tshirt_variants. NOT NULL únicamente cuando product_type=''tshirt'' (ver CHECK order_items_variant_matches_product_type); NULL para cap/combo.';
COMMENT ON COLUMN public.order_items.cap_variant_id IS 'Variante de gorra comprada, con FK real a cap_variants. NOT NULL únicamente cuando product_type=''cap'' (ver CHECK order_items_variant_matches_product_type); NULL para tshirt/combo.';

CREATE INDEX IF NOT EXISTS idx_order_items_tshirt_variant_id ON public.order_items (tshirt_variant_id);
CREATE INDEX IF NOT EXISTS idx_order_items_cap_variant_id ON public.order_items (cap_variant_id);


-- ============================================================
-- 3. Backfill de filas existentes + verificación de huérfanos ANTES de
-- imponer el CHECK (requisito explícito: "verifica que no quede ningún
-- order_item huérfano").
-- ============================================================
UPDATE public.order_items
SET tshirt_variant_id = variant_id
WHERE product_type = 'tshirt'
  AND EXISTS (SELECT 1 FROM public.tshirt_variants tv WHERE tv.id = order_items.variant_id);

UPDATE public.order_items
SET cap_variant_id = variant_id
WHERE product_type = 'cap'
  AND EXISTS (SELECT 1 FROM public.cap_variants cv WHERE cv.id = order_items.variant_id);

-- combo: tshirt_variant_id/cap_variant_id quedan NULL a propósito (ver
-- cabecera) — nada que hacer acá.

DO $$
DECLARE
  v_orphan_tshirt_count INT;
  v_orphan_cap_count    INT;
BEGIN
  SELECT COUNT(*) INTO v_orphan_tshirt_count
  FROM public.order_items
  WHERE product_type = 'tshirt' AND tshirt_variant_id IS NULL;

  SELECT COUNT(*) INTO v_orphan_cap_count
  FROM public.order_items
  WHERE product_type = 'cap' AND cap_variant_id IS NULL;

  IF v_orphan_tshirt_count > 0 OR v_orphan_cap_count > 0 THEN
    RAISE EXCEPTION 'order_items tiene % fila(s) tshirt y % fila(s) cap cuyo variant_id histórico ya no existe en tshirt_variants/cap_variants — no se puede backfillear con una FK real sin decidir primero qué hacer con esas filas huérfanas (ver order_items.variant_id para investigarlas). Esta migración se detiene sin aplicar el CHECK ni el trigger para no dejar datos inconsistentes.',
      v_orphan_tshirt_count, v_orphan_cap_count;
  END IF;
END $$;


-- ============================================================
-- 4. CHECK: exactamente la columna correspondiente a product_type está
-- poblada, nunca ambas, nunca ninguna cuando corresponde.
-- ============================================================
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_variant_matches_product_type CHECK (
    (product_type = 'tshirt' AND tshirt_variant_id IS NOT NULL AND cap_variant_id IS NULL)
    OR (product_type = 'cap' AND cap_variant_id IS NOT NULL AND tshirt_variant_id IS NULL)
    OR (product_type = 'combo' AND tshirt_variant_id IS NULL AND cap_variant_id IS NULL)
  );


-- ============================================================
-- 5. Trigger: la variante debe pertenecer realmente al product_id de la
-- línea (no basta con que el UUID exista) — solo al INSERT, esta tabla es
-- un snapshot congelado al comprar (ver order_items.product_id: "NULL si
-- el producto fue eliminado después de la compra", un UPDATE
-- administrativo futuro que lo desvincule no debe bloquearse por esto).
-- ============================================================
CREATE OR REPLACE FUNCTION public.enforce_order_item_variant_product_consistency()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.product_type = 'tshirt' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.tshirt_variants tv
      WHERE tv.id = NEW.tshirt_variant_id AND tv.tshirt_id = NEW.product_id
    ) THEN
      RAISE EXCEPTION 'order_items: tshirt_variant_id % no pertenece al product_id % (tshirt_variants.tshirt_id no coincide)', NEW.tshirt_variant_id, NEW.product_id;
    END IF;
  ELSIF NEW.product_type = 'cap' THEN
    IF NOT EXISTS (
      SELECT 1 FROM public.cap_variants cv
      WHERE cv.id = NEW.cap_variant_id AND cv.cap_id = NEW.product_id
    ) THEN
      RAISE EXCEPTION 'order_items: cap_variant_id % no pertenece al product_id % (cap_variants.cap_id no coincide)', NEW.cap_variant_id, NEW.product_id;
    END IF;
  END IF;
  -- combo: product_id ES el propio combo.id (ver cabecera) — no hay tabla
  -- de variantes propia que validar.

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_order_item_variant_product_consistency IS 'BEFORE INSERT en order_items: además de que tshirt_variant_id/cap_variant_id exista (ya lo garantiza la FK), valida que esa variante pertenezca realmente al product_id de la línea. Solo INSERT: order_items es un snapshot congelado, un UPDATE administrativo futuro (ej. desvincular product_id de un producto borrado) no debe bloquearse por esta regla.';

DROP TRIGGER IF EXISTS order_items_enforce_variant_product_consistency ON public.order_items;

CREATE TRIGGER order_items_enforce_variant_product_consistency
BEFORE INSERT ON public.order_items
FOR EACH ROW
EXECUTE FUNCTION public.enforce_order_item_variant_product_consistency();


-- ============================================================
-- 6. finalize_wompi_payment_attempt — puebla tshirt_variant_id/
-- cap_variant_id según product_type. Único cambio real de esta función
-- respecto a 20260911000000: el resto (idempotencia, DECLINED/VOIDED/
-- ERROR/stock_conflict/APPROVED, recuperación tras fallo interno) queda
-- byte-a-byte igual.
-- ============================================================
CREATE OR REPLACE FUNCTION public.finalize_wompi_payment_attempt(
  p_reference             TEXT,
  p_wompi_transaction_id  TEXT,
  p_wompi_status          TEXT,
  p_wompi_amount_in_cents BIGINT,
  p_wompi_currency        CHAR(3),
  p_wompi_payload         JSONB
)
RETURNS TABLE (order_id UUID, order_reference TEXT, already_processed BOOLEAN, attempt_status TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_attempt          public.payment_attempts%ROWTYPE;
  v_reservation       public.stock_reservations%ROWTYPE;
  v_order_id         UUID;
  v_order_reference  TEXT;
  v_payment_id       UUID;
  v_item             JSONB;
  v_item_product_type TEXT;
  -- ---- Diagnóstico (ver 20260910000000, sin cambios en este bloque) ----
  v_error_sqlstate     TEXT;
  v_error_message      TEXT;
  v_error_detail        TEXT;
  v_error_context        TEXT;
BEGIN
  SELECT * INTO v_attempt FROM public.payment_attempts WHERE reference = p_reference FOR UPDATE;

  IF v_attempt.id IS NULL THEN
    RAISE EXCEPTION 'Intento de pago no encontrado para la referencia %', p_reference;
  END IF;

  -- Idempotencia: ya se aprobó y ya tiene pedido — no repetir nada (ni
  -- pedido duplicado, ni el caller reenviará el correo de confirmación).
  IF v_attempt.status = 'approved' AND v_attempt.order_id IS NOT NULL THEN
    SELECT o.reference INTO v_order_reference FROM public.orders o WHERE o.id = v_attempt.order_id;
    RETURN QUERY SELECT v_attempt.order_id, v_order_reference, TRUE, v_attempt.status;
    RETURN;
  END IF;

  -- Idempotencia: ya se resolvió antes en un estado REALMENTE terminal.
  -- 'error' NO está en esta lista (ver 20260911000000, Defecto 1): a
  -- diferencia de declined/voided (decisión final de Wompi) y
  -- stock_conflict (la reserva ya no es válida), 'error' puede ser
  -- transitorio — un reintento con APPROVED debe volver a intentarlo.
  IF v_attempt.status IN ('declined', 'voided', 'stock_conflict') THEN
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, TRUE, v_attempt.status;
    RETURN;
  END IF;

  -- Se deja registro de la última respuesta cruda de Wompi pase lo que
  -- pase (auditoría), antes de decidir qué hacer con ella.
  UPDATE public.payment_attempts
  SET wompi_transaction_id = p_wompi_transaction_id,
      wompi_status = p_wompi_status,
      wompi_payload = p_wompi_payload
  WHERE id = v_attempt.id;

  IF p_wompi_status = 'PENDING' THEN
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'pending'::TEXT;
    RETURN;
  END IF;

  IF p_wompi_status IN ('DECLINED', 'VOIDED', 'ERROR') THEN
    UPDATE public.payment_attempts SET status = lower(p_wompi_status) WHERE id = v_attempt.id;
    -- Decisión FINAL de Wompi: liberar de inmediato sigue siendo correcto
    -- (sin cambios). Protegido (ver 20260911000000): si liberar fallara,
    -- no debe tapar el UPDATE de status ya aplicado.
    BEGIN
      PERFORM public.transition_stock_reservation(sr.id, 'released')
      FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'finalize_wompi_payment_attempt: % para % quedó registrado pero liberar su reserva falló: %',
        lower(p_wompi_status), p_reference, SQLERRM;
    END;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, lower(p_wompi_status);
    RETURN;
  END IF;

  IF p_wompi_status IS DISTINCT FROM 'APPROVED' THEN
    -- Estado no contemplado explícitamente por Wompi: se deja registrado
    -- (ya ocurrió arriba) pero no se procesa como aprobación.
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, v_attempt.status;
    RETURN;
  END IF;

  -- APPROVED: el monto/moneda que Wompi reporta como cobrado debe
  -- coincidir EXACTAMENTE con lo que se le pidió cobrar al iniciar el
  -- checkout. Un desajuste es permanente: liberar de inmediato sigue
  -- siendo correcto.
  IF p_wompi_amount_in_cents IS DISTINCT FROM v_attempt.amount_in_cents
     OR p_wompi_currency IS DISTINCT FROM v_attempt.currency THEN
    UPDATE public.payment_attempts SET status = 'error' WHERE id = v_attempt.id;
    BEGIN
      PERFORM public.transition_stock_reservation(sr.id, 'released')
      FROM public.stock_reservations sr WHERE sr.payment_attempt_id = v_attempt.id;
    EXCEPTION WHEN OTHERS THEN
      RAISE WARNING 'finalize_wompi_payment_attempt: desajuste de monto/moneda de % quedó registrado pero liberar su reserva falló: %',
        p_reference, SQLERRM;
    END;
    RAISE WARNING 'Monto/moneda reportado por Wompi (% %) no coincide con el intento de pago % (% %)',
      p_wompi_amount_in_cents, p_wompi_currency, p_reference, v_attempt.amount_in_cents, v_attempt.currency;
    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END IF;

  -- ---- Verificación de la reserva asociada (camisetas y/o gorras) ----
  SELECT * INTO v_reservation FROM public.stock_reservations WHERE payment_attempt_id = v_attempt.id FOR UPDATE;

  IF FOUND THEN
    IF v_reservation.status = 'active' AND v_reservation.expires_at < NOW() THEN
      PERFORM public.transition_stock_reservation(v_reservation.id, 'expired');
      v_reservation.status := 'expired';
    END IF;

    IF v_reservation.status <> 'active' THEN
      UPDATE public.payment_attempts SET status = 'stock_conflict' WHERE id = v_attempt.id;
      RAISE WARNING 'payment_attempt % (Wompi %) fue aprobado pero su stock_reservation % ya no está active (status=%) — no se crea el pedido, requiere revisión manual del cobro',
        p_reference, p_wompi_transaction_id, v_reservation.id, v_reservation.status;
      RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'stock_conflict'::TEXT;
      RETURN;
    END IF;
  END IF;

  -- Crear el pedido real desde el snapshot YA PRECIADO en
  -- prepare_wompi_payment — nunca se vuelve a recalcular precio/
  -- promociones acá.
  BEGIN
    INSERT INTO public.orders (
      profile_id, recipient_name, recipient_document_type, recipient_document_number,
      shipping_department, shipping_city, shipping_address, shipping_neighborhood, shipping_complement, shipping_notes, shipping_phone,
      customer_name, customer_email, customer_document, customer_phone,
      subtotal, discount, newsletter_discount, newsletter_discount_percentage, shipping_cost, total, status
    )
    VALUES (
      v_attempt.profile_id,
      v_attempt.checkout_payload->>'recipient_name',
      NULLIF(v_attempt.checkout_payload->>'recipient_document_type', ''),
      NULLIF(v_attempt.checkout_payload->>'recipient_document_number', ''),
      v_attempt.checkout_payload->>'shipping_department',
      v_attempt.checkout_payload->>'shipping_city',
      v_attempt.checkout_payload->>'shipping_address',
      v_attempt.checkout_payload->>'shipping_neighborhood',
      NULLIF(v_attempt.checkout_payload->>'shipping_complement', ''),
      NULLIF(v_attempt.checkout_payload->>'shipping_notes', ''),
      v_attempt.checkout_payload->>'shipping_phone',
      v_attempt.checkout_payload->>'customer_name',
      v_attempt.checkout_payload->>'customer_email',
      v_attempt.checkout_payload->>'customer_document',
      v_attempt.checkout_payload->>'customer_phone',
      (v_attempt.checkout_payload->>'subtotal')::NUMERIC,
      (v_attempt.checkout_payload->>'discount')::NUMERIC,
      (v_attempt.checkout_payload->>'newsletter_discount')::NUMERIC,
      NULLIF(v_attempt.checkout_payload->>'newsletter_discount_percentage', '')::SMALLINT,
      (v_attempt.checkout_payload->>'shipping_cost')::NUMERIC,
      (v_attempt.checkout_payload->>'total')::NUMERIC,
      'confirmed'
    )
    RETURNING id, reference INTO v_order_id, v_order_reference;

    FOR v_item IN SELECT * FROM jsonb_array_elements(v_attempt.checkout_payload->'items')
    LOOP
      v_item_product_type := COALESCE(v_item->>'product_type', 'tshirt');

      -- NUEVO (ver 20260912000000): tshirt_variant_id/cap_variant_id se
      -- pueblan según product_type — es lo que corrige la FK incorrecta
      -- de variant_id (causa raíz real de "Wompi aprueba pero el pedido
      -- de gorra no se crea"). variant_id se conserva tal cual (histórico,
      -- sin FK).
      INSERT INTO public.order_items (
        order_id, variant_id, tshirt_variant_id, cap_variant_id, product_id, product_type,
        quantity, unit_price, product_name, color, size, image_url, product_reference
      ) VALUES (
        v_order_id,
        (v_item->>'variant_id')::UUID,
        CASE WHEN v_item_product_type = 'tshirt' THEN (v_item->>'variant_id')::UUID END,
        CASE WHEN v_item_product_type = 'cap' THEN (v_item->>'variant_id')::UUID END,
        (v_item->>'product_id')::UUID,
        v_item_product_type,
        (v_item->>'quantity')::INT,
        (v_item->>'unit_price')::NUMERIC,
        v_item->>'product_name',
        v_item->>'color',
        v_item->>'size',
        v_item->>'image_url',
        v_item->>'product_reference'
      );
    END LOOP;

    -- Consume la reserva (si existía): descuenta on_hand y registra
    -- inventory_movements(sale) por cada línea (tshirt y/o cap).
    IF v_reservation.id IS NOT NULL THEN
      PERFORM public.transition_stock_reservation(v_reservation.id, 'consumed', v_order_id);
    END IF;

    INSERT INTO public.payment (order_id, status, amount, provider)
    VALUES (v_order_id, 'pending', (v_attempt.checkout_payload->>'total')::NUMERIC, 'wompi')
    RETURNING id INTO v_payment_id;

    UPDATE public.payment
    SET status = 'approved',
        provider_transaction_id = p_wompi_transaction_id,
        external_reference = v_attempt.reference,
        currency = p_wompi_currency,
        payment_date = NOW(),
        provider_response = p_wompi_payload
    WHERE id = v_payment_id;

    UPDATE public.payment_attempts
    SET status = 'approved', order_id = v_order_id
    WHERE id = v_attempt.id;
  EXCEPTION WHEN OTHERS THEN
    -- Fallo interno inesperado: NO libera la reserva (ver 20260911000000,
    -- Defecto 3) — se deja active (si sigue dentro de su TTL) para que un
    -- reintento posterior pueda completar el pedido de verdad con la
    -- MISMA reserva. Captura y persiste el error real (SQLSTATE/mensaje/
    -- detalle/contexto) en payment_attempts.last_error/last_error_detail.
    GET STACKED DIAGNOSTICS
      v_error_sqlstate = RETURNED_SQLSTATE,
      v_error_message = MESSAGE_TEXT,
      v_error_detail = PG_EXCEPTION_DETAIL,
      v_error_context = PG_EXCEPTION_CONTEXT;

    UPDATE public.payment_attempts
    SET status = 'error',
        last_error = format('[%s] %s', v_error_sqlstate, v_error_message),
        last_error_detail = jsonb_build_object('detail', v_error_detail, 'context', v_error_context)
    WHERE id = v_attempt.id;

    RAISE WARNING 'finalize_wompi_payment_attempt: fallo creando el pedido para % (reserva %, se deja la reserva tal cual para permitir un reintento seguro dentro de su TTL): [%] % — detail: % — context: %',
      p_reference, v_reservation.id, v_error_sqlstate, v_error_message, v_error_detail, v_error_context;

    RETURN QUERY SELECT NULL::UUID, NULL::TEXT, FALSE, 'error'::TEXT;
    RETURN;
  END;

  RETURN QUERY SELECT v_order_id, v_order_reference, FALSE, 'approved'::TEXT;
END;
$$;

COMMENT ON FUNCTION public.finalize_wompi_payment_attempt IS 'Única forma de convertir un payment_attempt en un pedido real (orders+order_items+payment), y solo cuando Wompi reporta APPROVED con monto/moneda coincidentes Y (si el carrito tenía camisetas/gorras) su stock_reservation sigue active y no expirada. order_items.tshirt_variant_id/cap_variant_id se pueblan según product_type (ver 20260912000000, corrige la FK incorrecta que antes rompía toda compra de gorra). Idempotente: order_id ya seteado nunca crea otro pedido; status=error no es terminal (permite reintento seguro tras un fallo interno, ver 20260911000000). Captura y persiste el error real en payment_attempts.last_error/last_error_detail ante cualquier fallo inesperado. SOLO invocable por service_role (webhook/servidor) — nunca desde el navegador.';

REVOKE ALL ON FUNCTION public.finalize_wompi_payment_attempt FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.finalize_wompi_payment_attempt TO service_role;

COMMIT;
