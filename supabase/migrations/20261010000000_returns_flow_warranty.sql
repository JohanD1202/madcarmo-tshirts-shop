-- ============================================================
-- Migration: flujo de devoluciones definitivo + ventana de garantía
-- ============================================================
-- Aditiva sobre 20261009000000..0003 (que aún NO se han aplicado — se
-- aplican JUNTO con esta, en orden). No recrea tablas: solo ajusta el CHECK
-- de estado, la máquina de transiciones y create_return.
--
-- Cambios:
--   1. Estado nuevo 'aceptada_y_reembolsada' (une 'aceptada' + 'reembolsada').
--      Los valores viejos se conservan en el CHECK para devoluciones
--      históricas.
--   2. Flujo ACTIVO definitivo:
--        solicitud_recibida -> en_revision
--        en_revision         -> en_transito
--        en_transito         -> recibida
--        recibida            -> aceptada_y_reembolsada | no_aceptada
--        aceptada_y_reembolsada -> cerrada
--        no_aceptada         -> cerrada
--      Se ELIMINA 'aprobada' del flujo activo (en_revision pasa directo a
--      en_transito). 'rechazada' sale del flujo activo. Ambos quedan como
--      valores válidos con "salida" para devoluciones históricas.
--   3. Ventana de solicitud POR MOTIVO:
--        - retracto / comercial (talla_incorrecta, color_incorrecto,
--          retracto, otro): 5 días hábiles desde delivered_at.
--        - garantía (producto_equivocado, producto_averiado,
--          defecto_fabrica, no_cumple_descripcion): 90 días CALENDARIO
--          desde delivered_at.
--      No se mezclan: cada línea se valida contra la ventana de su motivo.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. CHECK de estado: + 'aceptada_y_reembolsada'
-- ============================================================
ALTER TABLE public.returns DROP CONSTRAINT IF EXISTS returns_status_check;
ALTER TABLE public.returns ADD CONSTRAINT returns_status_check CHECK (status IN (
  'solicitud_recibida',
  'en_revision',
  'informacion_adicional_requerida',
  'aprobada',
  'recogida_pendiente',
  'en_transito',
  'recibida',
  'en_inspeccion',
  'aceptada',
  'aceptada_y_reembolsada',
  'no_aceptada',
  'reembolso_pendiente',
  'reembolsada',
  'rechazada',
  'cerrada'
));

COMMENT ON COLUMN public.returns.status IS 'Flujo forward-only definitivo: solicitud_recibida -> en_revision -> en_transito -> recibida -> (aceptada_y_reembolsada | no_aceptada) -> cerrada. aprobada/rechazada/aceptada/reembolsada quedan solo como valores históricos. Ver RETURN_STATUS_TRANSITIONS en lib/returns/return_constants.ts y prevent_returns_status_regression.';

-- ============================================================
-- 2. within_calendar_days — ventana de garantía (días calendario)
-- ============================================================
-- Espejo "de calendario" de within_business_days (20261009000000): TRUE si
-- p_from está dentro de p_days días CALENDARIO contados hasta hoy, en zona
-- America/Bogota. NULL -> FALSE (un pedido sin fecha de entrega no admite
-- devolución). Una entrega registrada "en el futuro" (diferencia negativa)
-- también da TRUE (la ventana completa por delante).
CREATE OR REPLACE FUNCTION public.within_calendar_days(p_from TIMESTAMPTZ, p_days INT)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SET search_path = public
AS $$
  SELECT p_from IS NOT NULL
     AND (
       (now() AT TIME ZONE 'America/Bogota')::date
       - (p_from AT TIME ZONE 'America/Bogota')::date
     ) <= p_days;
$$;

COMMENT ON FUNCTION public.within_calendar_days IS 'TRUE si p_from está dentro de p_days días calendario (zona America/Bogota) contados hasta hoy. Usado por create_return para la ventana de garantía (90 días). Espejo de WARRANTY_WINDOW_CALENDAR_DAYS en lib/returns/return_policy.ts.';

-- ============================================================
-- 3. prevent_returns_status_regression — máquina de estados definitiva
-- ============================================================
-- Espejo EXACTO de RETURN_STATUS_TRANSITIONS (lib/returns/return_constants.ts)
-- y del check de la Server Action (lib/returns/return_status_rules.ts). El
-- bloque "salidas de estados retirados" NO recibe entradas nuevas desde el
-- flujo activo — solo deja avanzar/cerrar una devolución histórica.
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
      (OLD.status = 'en_revision' AND NEW.status = 'en_transito') OR
      (OLD.status = 'en_transito' AND NEW.status = 'recibida') OR
      (OLD.status = 'recibida' AND NEW.status IN ('aceptada_y_reembolsada', 'no_aceptada')) OR
      (OLD.status = 'aceptada_y_reembolsada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'no_aceptada' AND NEW.status = 'cerrada') OR
      -- ---- Salidas de estados retirados del flujo activo (solo históricos) ----
      (OLD.status = 'en_revision' AND NEW.status = 'rechazada') OR
      (OLD.status = 'aprobada' AND NEW.status IN ('en_transito', 'cerrada')) OR
      (OLD.status = 'rechazada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'aceptada' AND NEW.status IN ('aceptada_y_reembolsada', 'reembolsada', 'cerrada')) OR
      (OLD.status = 'reembolsada' AND NEW.status = 'cerrada') OR
      (OLD.status = 'informacion_adicional_requerida' AND NEW.status IN ('en_transito', 'cerrada')) OR
      (OLD.status = 'recogida_pendiente' AND NEW.status IN ('en_transito', 'cerrada')) OR
      (OLD.status = 'en_inspeccion' AND NEW.status IN ('aceptada_y_reembolsada', 'no_aceptada', 'cerrada')) OR
      (OLD.status = 'reembolso_pendiente' AND NEW.status = 'cerrada')
    ) THEN
      RAISE EXCEPTION 'Transición de estado de devolución no permitida: % -> %. El flujo solo avanza.', OLD.status, NEW.status;
    END IF;
  END IF;

  RETURN NEW;
END;
$$;

-- ============================================================
-- 4. create_return — ventana por motivo (retracto vs garantía)
-- ============================================================
-- Misma firma que 20261009000003 -> CREATE OR REPLACE. Único cambio real:
-- el chequeo único within_business_days(delivered_at, 5) se reemplaza por
-- una validación POR LÍNEA según el tipo de motivo. Todo lo demás
-- (pedido propio, delivered, Bajo Pedido, cantidades, reason_detail,
-- 1..5 evidencias, snapshot) se conserva idéntico.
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
  v_total_ev   INT;
  v_valid_reasons TEXT[] := ARRAY['talla_incorrecta','color_incorrecto','producto_equivocado','producto_averiado','defecto_fabrica','no_cumple_descripcion','retracto','otro'];
  -- Motivos con ventana de retracto/comercial (5 días hábiles). El resto
  -- (producto_equivocado, producto_averiado, defecto_fabrica,
  -- no_cumple_descripcion) usa la ventana de garantía (90 días calendario).
  v_retracto_reasons TEXT[] := ARRAY['talla_incorrecta','color_incorrecto','retracto','otro'];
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

  SELECT COUNT(*) INTO v_total_ev
  FROM jsonb_each(COALESCE(p_evidence, '{}'::jsonb)) AS e(key, value)
  CROSS JOIN LATERAL jsonb_array_elements_text(
    CASE WHEN jsonb_typeof(e.value) = 'array' THEN e.value ELSE '[]'::jsonb END
  ) AS p(path)
  WHERE p.path LIKE (v_uid::text || '/%');

  IF v_total_ev < 1 THEN
    RAISE EXCEPTION 'Debes adjuntar al menos 1 archivo (foto o video) a tu solicitud de devolución';
  END IF;
  IF v_total_ev > 5 THEN
    RAISE EXCEPTION 'Puedes adjuntar como máximo 5 archivos en total a tu solicitud de devolución';
  END IF;

  -- Pedido del usuario, entregado. La ventana se valida POR LÍNEA más abajo.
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
    IF v_detail = '' THEN
      RAISE EXCEPTION 'Debes describir con detalle el motivo de la devolución en "Cuéntanos más"';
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

    -- Ventana por motivo: retracto = 5 días hábiles; garantía = 90 días calendario.
    IF v_reason = ANY (v_retracto_reasons) THEN
      IF NOT public.within_business_days(v_order.delivered_at, 5) THEN
        RAISE EXCEPTION 'El plazo de retracto (5 días hábiles desde la entrega) para "%" ya venció', v_oi.product_name;
      END IF;
    ELSE
      IF NOT public.within_calendar_days(v_order.delivered_at, 90) THEN
        RAISE EXCEPTION 'El plazo de garantía (90 días desde la entrega) para "%" ya venció', v_oi.product_name;
      END IF;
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

COMMENT ON FUNCTION public.create_return IS 'Única vía de creación de una devolución. SECURITY DEFINER: profile_id = auth.uid(). Valida pedido propio, estado delivered, Bajo Pedido, cantidades, reason_detail y 1..5 evidencias. Ventana POR MOTIVO: retracto/comercial = 5 días hábiles; garantía = 90 días calendario desde delivered_at. Congela product_id/product_reference. Devuelve id + number.';

REVOKE ALL ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;

COMMIT;
