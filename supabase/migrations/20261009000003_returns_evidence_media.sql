-- ============================================================
-- Migration: evidencias de devolución — fotos + videos, 1..5 archivos,
--            "Cuéntanos más" obligatorio
-- ============================================================
-- Contexto:
--   1. El bucket privado `return-evidence` (ver 20261009000000) solo
--      aceptaba imágenes y topaba a 10 MB. Ahora el asistente de
--      devolución permite adjuntar TAMBIÉN videos (el cliente puede grabar
--      el producto explicando el caso). Se amplían los mime types y el
--      límite de tamaño por archivo. El límite de CANTIDAD (1..5 archivos
--      en total por devolución) es lógico, no del bucket — se valida en
--      create_return y en la Server Action.
--   2. `return_items.reason_detail` ("Cuéntanos más") pasa a ser
--      OBLIGATORIO para una devolución nueva. No se agrega un CHECK a la
--      columna (devoluciones históricas la tienen en ''); se valida dentro
--      de create_return, la única puerta de creación.
--   3. Se valida en create_return que el total de archivos de evidencia
--      (sumando todas las líneas, contando solo rutas dentro de la carpeta
--      del propio usuario) esté entre 1 y 5.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. Bucket return-evidence: fotos + videos, 50 MB por archivo
-- ============================================================
UPDATE storage.buckets
SET
  allowed_mime_types = ARRAY[
    'image/jpeg', 'image/png', 'image/webp',
    'video/mp4', 'video/quicktime', 'video/webm'
  ],
  file_size_limit = 52428800 -- 50 MB (videos cortos de teléfono)
WHERE id = 'return-evidence';

-- ============================================================
-- 2. create_return: reason_detail obligatorio + 1..5 archivos
-- ============================================================
-- Misma firma exacta que 20261009000002 -> CREATE OR REPLACE. Cambios:
--   * v_detail no puede quedar vacío.
--   * v_total_ev (archivos de evidencia válidos, todas las líneas) entre 1 y 5.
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

  -- Total de archivos de evidencia (todas las líneas), contando SOLO rutas
  -- dentro de la carpeta del propio usuario — mismo criterio que el INSERT
  -- de evidencias más abajo. El CASE evita que jsonb_array_elements_text
  -- reciba un valor que no sea array (WHERE no alcanza: la función se
  -- evalúa antes del filtro en el join lateral).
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

COMMENT ON FUNCTION public.create_return IS 'Única vía de creación de una devolución. SECURITY DEFINER: profile_id = auth.uid(). Valida pedido propio, estado delivered, ventana de 5 días hábiles, cantidades vs compradas menos ya devueltas, excluye Bajo Pedido, exige reason_detail y entre 1 y 5 archivos de evidencia. Congela product_id/product_reference. Devuelve id + number.';

REVOKE ALL ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_return(UUID, JSONB, TEXT, TEXT, TEXT, TEXT, JSONB) TO authenticated;

COMMIT;
