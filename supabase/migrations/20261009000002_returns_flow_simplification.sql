-- ============================================================
-- Migration: simplificación del flujo de estados de devolución +
--            snapshot de product_id / product_reference en return_items
-- ============================================================
-- Contexto:
--   1. FLUJO DE ESTADOS. El ciclo activo de una devolución se reduce a:
--        solicitud_recibida -> en_revision
--        en_revision         -> aprobada | rechazada
--        aprobada            -> en_transito
--        en_transito         -> recibida
--        recibida            -> aceptada | no_aceptada
--        aceptada            -> reembolsada
--        no_aceptada         -> cerrada
--        reembolsada         -> cerrada
--        rechazada           -> cerrada
--      Se sacan del flujo ACTIVO (ninguna transición nueva entra a ellos):
--        - informacion_adicional_requerida
--        - recogida_pendiente   (aprobada pasa directo a en_transito)
--        - en_inspeccion        (recibida pasa directo a aceptada/no_aceptada)
--        - reembolso_pendiente  (aceptada pasa directo a reembolsada)
--      NO se borran de returns_status_check ni del historial: devoluciones
--      viejas pueden tener esos valores y deben seguir leyéndose. El trigger
--      conserva además una "salida" desde cada uno de ellos, para que una
--      devolución histórica atascada en un estado retirado todavía pueda
--      avanzar/cerrarse.
--
--   2. SNAPSHOT product_id / product_reference. return_items ya congela el
--      resto de la línea (nombre, color, talla, imagen, precio). Se agregan
--      product_id y product_reference para poder mostrar la referencia en
--      negrilla y el desglose real de un Combo (resuelto en vivo contra
--      `combo` por product_id) en el detalle de la devolución y en los
--      correos — mismo nivel de detalle que Admin -> Pedidos, sin re-joinear
--      order_items en cada vista. Mismo criterio de snapshot que el resto de
--      columnas de return_items (ver 20261009000000).
-- ============================================================

BEGIN;

-- ============================================================
-- 1. return_items: product_id + product_reference (snapshot)
-- ============================================================
ALTER TABLE public.return_items
  ADD COLUMN IF NOT EXISTS product_id        UUID,
  ADD COLUMN IF NOT EXISTS product_reference TEXT;

COMMENT ON COLUMN public.return_items.product_id IS 'Copia congelada de order_items.product_id al momento de la solicitud. Referencia BLANDA (sin FK, igual que order_items.product_id): sirve para resolver EN VIVO la composición de un Combo (product_type = ''combo'') contra `combo`.id — mismo criterio que resolveOrderItemsDetail en orders_service.ts.';
COMMENT ON COLUMN public.return_items.product_reference IS 'Copia congelada de order_items.product_reference (MDC-0001... / referencia del combo) al momento de la solicitud. NULL para líneas de devoluciones anteriores a esta migración cuyo order_items tampoco la tenía.';

-- Backfill desde order_items (order_item_id es referencia blanda pero
-- order_items nunca se borra si hay devoluciones asociadas — orders tiene
-- ON DELETE RESTRICT hacia returns).
UPDATE public.return_items ri
SET product_id        = oi.product_id,
    product_reference = oi.product_reference
FROM public.order_items oi
WHERE oi.id = ri.order_item_id
  AND (ri.product_id IS NULL AND ri.product_reference IS NULL);

-- ============================================================
-- 2. get_returnable_order_items: agrega product_reference
-- ============================================================
-- Cambia la firma (nueva columna en RETURNS TABLE) -> hay que DROP + CREATE.
DROP FUNCTION IF EXISTS public.get_returnable_order_items(UUID);

CREATE FUNCTION public.get_returnable_order_items(p_order_id UUID)
RETURNS TABLE (
  order_item_id     UUID,
  product_type      TEXT,
  product_id        UUID,
  product_reference TEXT,
  product_name      TEXT,
  color             TEXT,
  size              TEXT,
  image_url         TEXT,
  unit_price        NUMERIC,
  quantity          INT,
  already_returned  INT,
  made_to_order     BOOLEAN
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid    UUID := auth.uid();
  v_status TEXT;
BEGIN
  IF v_uid IS NULL THEN
    RETURN;
  END IF;

  SELECT o.status INTO v_status
  FROM public.orders o
  WHERE o.id = p_order_id AND o.profile_id = v_uid;

  IF v_status IS NULL OR v_status <> 'delivered' THEN
    RETURN; -- pedido ajeno / inexistente / no entregado: sin filas
  END IF;

  RETURN QUERY
  SELECT
    oi.id,
    oi.product_type,
    oi.product_id,
    oi.product_reference,
    oi.product_name,
    COALESCE(oi.color, ''),
    COALESCE(oi.size, ''),
    COALESCE(oi.image_url, ''),
    oi.unit_price,
    oi.quantity,
    COALESCE((
      SELECT SUM(ri.quantity)::int
      FROM public.return_items ri
      JOIN public.returns r ON r.id = ri.return_id
      WHERE ri.order_item_id = oi.id AND r.status <> 'rechazada'
    ), 0),
    CASE oi.product_type
      WHEN 'tshirt' THEN COALESCE((SELECT t.made_to_order FROM public.tshirt t WHERE t.id = oi.product_id), FALSE)
      WHEN 'cap'    THEN COALESCE((SELECT c.made_to_order FROM public.cap c WHERE c.id = oi.product_id), FALSE)
      ELSE FALSE -- combos nunca contienen ítems made_to_order (20261001000000)
    END
  FROM public.order_items oi
  WHERE oi.order_id = p_order_id
  ORDER BY oi.id;
END;
$$;

COMMENT ON FUNCTION public.get_returnable_order_items IS 'Líneas de un pedido ENTREGADO del usuario autenticado, con made_to_order resuelto, product_reference y la cantidad ya comprometida en otras devoluciones no rechazadas. Solo lectura para el asistente de "Solicitar devolución". Sin match -> 0 filas.';

REVOKE ALL ON FUNCTION public.get_returnable_order_items(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_returnable_order_items(UUID) TO authenticated;

-- ============================================================
-- 3. create_return: snapshot de product_id / product_reference
-- ============================================================
-- Misma firma exacta -> CREATE OR REPLACE alcanza. Único cambio real: el
-- SELECT de v_oi y el INSERT en return_items ahora incluyen product_id y
-- product_reference.
CREATE OR REPLACE FUNCTION public.create_return(
  p_order_id         UUID,
  p_items            JSONB,
  p_pickup_address   TEXT,
  p_pickup_city      TEXT,
  p_pickup_department TEXT,
  p_pickup_notes     TEXT DEFAULT '',
  p_evidence         JSONB DEFAULT '{}'::jsonb
)
RETURNS TABLE (id UUID, number TEXT)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid        UUID := auth.uid();
  v_order      RECORD;
  v_return_id  UUID;
  v_number     TEXT;
  v_item       JSONB;
  v_oi         RECORD;
  v_qty        INT;
  v_reason     TEXT;
  v_detail     TEXT;
  v_already    INT;
  v_mto        BOOLEAN;
  v_ri_id      UUID;
  v_ev         JSONB;
  v_path       TEXT;
  v_name       TEXT;
  v_email      TEXT;
  v_phone      TEXT;
  v_valid_reasons TEXT[] := ARRAY['talla_incorrecta','color_incorrecto','producto_equivocado','producto_averiado','defecto_fabrica','no_cumple_descripcion','retracto','otro'];
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Debes iniciar sesión para solicitar una devolución';
  END IF;

  IF p_items IS NULL OR jsonb_typeof(p_items) <> 'array' OR jsonb_array_length(p_items) = 0 THEN
    RAISE EXCEPTION 'Debes seleccionar al menos un producto para devolver';
  END IF;

  IF TRIM(COALESCE(p_pickup_address, '')) = '' OR TRIM(COALESCE(p_pickup_city, '')) = ''
     OR TRIM(COALESCE(p_pickup_department, '')) = '' THEN
    RAISE EXCEPTION 'La dirección de recogida es obligatoria';
  END IF;

  -- Pedido del usuario, entregado, dentro de la ventana de 5 días hábiles.
  SELECT o.id, o.status, o.delivered_at, o.customer_name, o.customer_email, o.customer_phone
    INTO v_order
  FROM public.orders o
  WHERE o.id = p_order_id AND o.profile_id = v_uid;

  IF v_order.id IS NULL THEN
    RAISE EXCEPTION 'Pedido no encontrado';
  END IF;
  IF v_order.status <> 'delivered' THEN
    RAISE EXCEPTION 'Solo puedes solicitar la devolución de un pedido entregado';
  END IF;
  IF NOT public.within_business_days(v_order.delivered_at, 5) THEN
    RAISE EXCEPTION 'El plazo para solicitar la devolución de este pedido (5 días hábiles desde la entrega) ya venció';
  END IF;

  v_name  := COALESCE(NULLIF(TRIM(v_order.customer_name), ''), 'Cliente');
  v_email := lower(COALESCE(NULLIF(TRIM(v_order.customer_email), ''), ''));
  v_phone := COALESCE(NULLIF(TRIM(v_order.customer_phone), ''), '');
  IF v_email = '' THEN
    RAISE EXCEPTION 'El pedido no tiene un correo asociado';
  END IF;

  INSERT INTO public.returns (
    order_id, profile_id, customer_name, customer_email, customer_phone,
    pickup_address, pickup_city, pickup_department, pickup_notes
  ) VALUES (
    p_order_id, v_uid, v_name, v_email, v_phone,
    TRIM(p_pickup_address), TRIM(p_pickup_city), TRIM(p_pickup_department), COALESCE(TRIM(p_pickup_notes), '')
  )
  RETURNING returns.id, returns.number INTO v_return_id, v_number;

  FOR v_item IN SELECT jsonb_array_elements(p_items)
  LOOP
    v_qty    := COALESCE((v_item->>'quantity')::int, 0);
    v_reason := COALESCE(v_item->>'reason', '');
    v_detail := COALESCE(TRIM(v_item->>'reason_detail'), '');

    IF v_qty <= 0 THEN
      RAISE EXCEPTION 'La cantidad a devolver debe ser mayor que cero';
    END IF;
    IF NOT (v_reason = ANY (v_valid_reasons)) THEN
      RAISE EXCEPTION 'Motivo de devolución inválido: %', v_reason;
    END IF;

    SELECT oi.id, oi.product_type, oi.product_id, oi.product_reference, oi.product_name, oi.color, oi.size,
           oi.image_url, oi.unit_price, oi.quantity
      INTO v_oi
    FROM public.order_items oi
    WHERE oi.id = (v_item->>'order_item_id')::uuid AND oi.order_id = p_order_id;

    IF v_oi.id IS NULL THEN
      RAISE EXCEPTION 'Uno de los productos no pertenece a este pedido';
    END IF;

    -- Bajo Pedido: nunca elegible.
    v_mto := CASE v_oi.product_type
      WHEN 'tshirt' THEN COALESCE((SELECT t.made_to_order FROM public.tshirt t WHERE t.id = v_oi.product_id), FALSE)
      WHEN 'cap'    THEN COALESCE((SELECT c.made_to_order FROM public.cap c WHERE c.id = v_oi.product_id), FALSE)
      ELSE FALSE
    END;
    IF v_mto THEN
      RAISE EXCEPTION 'El producto "%" es Bajo Pedido y no admite devolución', v_oi.product_name;
    END IF;

    -- Cantidad disponible = comprada - ya comprometida en devoluciones no rechazadas.
    SELECT COALESCE(SUM(ri.quantity), 0)::int INTO v_already
    FROM public.return_items ri
    JOIN public.returns r ON r.id = ri.return_id
    WHERE ri.order_item_id = v_oi.id AND r.status <> 'rechazada';

    IF v_qty > (v_oi.quantity - v_already) THEN
      RAISE EXCEPTION 'La cantidad a devolver de "%" supera lo disponible (comprado: %, ya en devolución: %)',
        v_oi.product_name, v_oi.quantity, v_already;
    END IF;

    INSERT INTO public.return_items (
      return_id, order_item_id, product_id, product_reference, product_type, product_name, color, size,
      image_url, unit_price, quantity, reason, reason_detail
    ) VALUES (
      v_return_id, v_oi.id, v_oi.product_id, v_oi.product_reference, v_oi.product_type, v_oi.product_name,
      COALESCE(v_oi.color, ''), COALESCE(v_oi.size, ''), COALESCE(v_oi.image_url, ''),
      v_oi.unit_price, v_qty, v_reason, v_detail
    )
    RETURNING return_items.id INTO v_ri_id;

    -- Evidencias de esta línea (si vienen). Solo rutas dentro de la carpeta
    -- del propio usuario.
    v_ev := p_evidence -> (v_item->>'order_item_id');
    IF v_ev IS NOT NULL AND jsonb_typeof(v_ev) = 'array' THEN
      FOR v_path IN SELECT jsonb_array_elements_text(v_ev)
      LOOP
        IF v_path LIKE (v_uid::text || '/%') THEN
          INSERT INTO public.return_item_evidence (return_item_id, storage_path)
          VALUES (v_ri_id, v_path);
        END IF;
      END LOOP;
    END IF;
  END LOOP;

  RETURN QUERY SELECT v_return_id, v_number;
END;
$$;

COMMENT ON FUNCTION public.create_return IS 'Única vía de creación de una devolución. SECURITY DEFINER: profile_id = auth.uid(). Valida pedido propio, estado delivered, ventana de 5 días hábiles, cantidades vs compradas menos ya devueltas, y excluye productos Bajo Pedido. Congela product_id/product_reference además del resto del snapshot. Devuelve id + number.';

REVOKE ALL ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;

-- ============================================================
-- 4. prevent_returns_status_regression: máquina de estados simplificada
-- ============================================================
-- Espejo EXACTO de RETURN_STATUS_TRANSITIONS en lib/returns/return_constants.ts
-- y del check de la Server Action (lib/returns/return_status_rules.ts). El
-- bloque "salidas de estados retirados" NO recibe entradas nuevas desde el
-- flujo activo — solo deja avanzar una devolución histórica que ya esté en
-- uno de esos estados.
CREATE OR REPLACE FUNCTION public.prevent_returns_status_regression()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
    IF NOT (
      -- ---- Flujo activo ----
      (OLD.status = 'solicitud_recibida' AND NEW.status = 'en_revision') OR
      (OLD.status = 'en_revision' AND NEW.status IN ('aprobada', 'rechazada')) OR
      (OLD.status = 'aprobada' AND NEW.status = 'en_transito') OR
      (OLD.status = 'en_transito' AND NEW.status = 'recibida') OR
      (OLD.status = 'recibida' AND NEW.status IN ('aceptada', 'no_aceptada')) OR
      (OLD.status = 'aceptada' AND NEW.status = 'reembolsada') OR
      (OLD.status = 'no_aceptada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'reembolsada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'rechazada' AND NEW.status = 'cerrada') OR
      -- ---- Salidas de estados retirados del flujo activo (solo históricos) ----
      (OLD.status = 'informacion_adicional_requerida' AND NEW.status IN ('aprobada', 'rechazada')) OR
      (OLD.status = 'recogida_pendiente' AND NEW.status = 'en_transito') OR
      (OLD.status = 'en_inspeccion' AND NEW.status IN ('aceptada', 'no_aceptada')) OR
      (OLD.status = 'reembolso_pendiente' AND NEW.status = 'reembolsada')
    ) THEN
      RAISE EXCEPTION 'Transición de estado de devolución no permitida: % -> %. El flujo solo avanza.', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

COMMIT;
