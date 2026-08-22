-- ============================================================
-- Migration: Admin -> Stock (Fase 2) — RPC de ajuste + vista de listado
-- ============================================================
-- Contexto:
--   Fase 1 (20260906*) dejó tshirt_variant_stock/stock_reservations/
--   stock_reservation_items/inventory_movements/stock_reservation_settings
--   con RLS activado y CERO policies de escritura para nadie (ni admin):
--   toda escritura pasa exclusivamente por funciones SECURITY DEFINER. Esta
--   migración agrega la primera (y única, en esta fase) vía de escritura
--   pensada para un humano (el admin), en vez del checkout/webhook.
--
--   NO se toca ninguna tabla de Fase 1 ni sus policies existentes. NO se
--   toca reserve_tshirt_variant_stock / transition_stock_reservation /
--   release_expired_stock_reservations / prepare_wompi_payment /
--   finalize_wompi_payment_attempt.
--
-- Alcance:
--   1. admin_set_tshirt_variant_stock(variant_id, new_on_hand, note):
--      única forma de modificar on_hand desde Admin. A diferencia de las
--      RPC de Fase 1 (invocadas por checkout/webhook, sin sesión de
--      usuario reconocible más allá de auth.uid() para invitados), esta
--      SÍ corre con la sesión real del admin (GRANT a `authenticated`,
--      nunca a `anon`) — por eso valida adentro `public.is_admin()`
--      explícitamente (RLS no protege nada dentro de una función
--      SECURITY DEFINER: la validación tiene que vivir en el cuerpo).
--      Reutiliza `public.is_admin()` tal cual —  NINGÚN sistema de
--      autorización nuevo. Transaccional: bloquea la fila
--      (SELECT...FOR UPDATE, creándola primero con on_hand=0 si la
--      variante todavía no estaba gestionada — así "inicializar" y
--      "editar" son la misma operación), valida
--      new_on_hand >= reserved, actualiza on_hand y registra
--      inventory_movements en la MISMA transacción (si algo falla,
--      Postgres revierte todo: nunca queda el stock actualizado sin su
--      movimiento, ni viceversa). `reserved` nunca es un parámetro de
--      esta función — no hay forma de que Admin lo module directamente.
--   2. admin_tshirt_variant_stock (VIEW, security_invoker=true): una fila
--      por variante de camiseta con columnas planas (nombre/referencia del
--      producto, color, talla, imagen principal, on_hand/reserved/
--      available, si está gestionada) para que el listado de Admin pueda
--      buscar/filtrar/paginar con querys PostgREST normales (`.ilike`,
--      `.eq`, `.range`), igual que ya hace getAdminOrdersPage sobre
--      `orders` — sin esto, filtrar por "disponible = on_hand - reserved"
--      requeriría comparar dos columnas de tablas distintas, que
--      PostgREST no expresa directamente. `security_invoker = true` es
--      obligatorio: sin él, Postgres (desde PG15) evalúa las políticas
--      RLS de las tablas subyacentes con los privilegios del DUEÑO de la
--      vista, no de quien la consulta — con eso desactivado por accidente,
--      cualquier usuario autenticado (no solo admin) podría leer
--      on_hand/reserved reales a través de la vista, aunque
--      tshirt_variant_stock siga sin policy pública. Con
--      security_invoker=true, la policy "admin can view
--      tshirt_variant_stock" de Fase 1 se sigue aplicando normalmente: un
--      usuario autenticado no-admin que consulte esta vista simplemente
--      recibe on_hand/reserved/available en NULL (el LEFT JOIN no
--      encuentra filas visibles para él), nunca ve montos reales. La
--      capa de aplicación (requireAdmin() en cada Server Action, igual
--      patrón que el resto del Admin) sigue siendo el filtro real: esta
--      vista nunca se consulta fuera de código ya protegido por
--      requireAdmin().
-- ============================================================

BEGIN;

-- ============================================================
-- 1. admin_set_tshirt_variant_stock
-- ============================================================
CREATE OR REPLACE FUNCTION public.admin_set_tshirt_variant_stock(
  p_variant_id  UUID,
  p_new_on_hand INT,
  p_note        TEXT DEFAULT NULL
)
RETURNS TABLE (variant_id UUID, on_hand INT, reserved INT, available INT, movement_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_admin_id      UUID := auth.uid();
  v_old_on_hand   INT;
  v_reserved      INT;
  v_delta         INT;
  v_movement_type TEXT;
  v_movement_id   UUID;
BEGIN
  IF NOT public.is_admin() THEN
    RAISE EXCEPTION 'Solo un administrador puede modificar el inventario';
  END IF;

  IF p_variant_id IS NULL THEN
    RAISE EXCEPTION 'Variante inválida';
  END IF;

  IF p_new_on_hand IS NULL OR p_new_on_hand < 0 THEN
    RAISE EXCEPTION 'El stock físico no puede ser negativo';
  END IF;

  IF NOT EXISTS (SELECT 1 FROM public.tshirt_variants tv WHERE tv.id = p_variant_id) THEN
    RAISE EXCEPTION 'La variante no existe';
  END IF;

  -- Crea la fila (on_hand=0, reserved=0) SOLO si la variante todavía no
  -- estaba gestionada — "inicializar" y "editar" son entonces la misma
  -- ruta de código de acá en adelante. No-op si ya existía.
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved)
  VALUES (p_variant_id, 0, 0)
  ON CONFLICT (variant_id) DO NOTHING;

  -- Bloquea la fila antes de decidir nada: una reserva concurrente
  -- (reserve_tshirt_variant_stock) que esté tocando esta misma variante
  -- en ese instante espera a que termine esta transacción — reserved no
  -- puede cambiar por debajo de este admin mientras decide.
  SELECT tvs.on_hand, tvs.reserved INTO v_old_on_hand, v_reserved
  FROM public.tshirt_variant_stock tvs
  WHERE tvs.variant_id = p_variant_id
  FOR UPDATE;

  -- Regla crítica (ver especificación): nunca on_hand < reserved.
  IF p_new_on_hand < v_reserved THEN
    RAISE EXCEPTION 'El stock físico no puede ser menor que las unidades actualmente reservadas (reservadas: %)', v_reserved;
  END IF;

  v_delta := p_new_on_hand - v_old_on_hand;

  UPDATE public.tshirt_variant_stock tvs
  SET on_hand = p_new_on_hand
  WHERE tvs.variant_id = p_variant_id;

  -- Sin cambio real (admin reingresó el mismo número): no se registra un
  -- movimiento vacío.
  IF v_delta <> 0 THEN
    v_movement_type := CASE WHEN v_delta > 0 THEN 'restock' ELSE 'adjustment' END;

    INSERT INTO public.inventory_movements (
      variant_id, product_type, movement_type, quantity_delta, order_id, reservation_id, created_by, note
    ) VALUES (
      p_variant_id, 'tshirt', v_movement_type, v_delta, NULL, NULL, v_admin_id, NULLIF(TRIM(p_note), '')
    )
    RETURNING id INTO v_movement_id;
  END IF;

  RETURN QUERY SELECT p_variant_id, p_new_on_hand, v_reserved, p_new_on_hand - v_reserved, v_movement_id;
END;
$$;

COMMENT ON FUNCTION public.admin_set_tshirt_variant_stock IS 'Única forma de modificar tshirt_variant_stock.on_hand desde Admin -> Stock. Inicializa la fila si la variante no estaba gestionada todavía. Nunca permite on_hand < reserved. reserved NUNCA es parámetro: administrado exclusivamente por el sistema de reservas (Fase 1). Registra inventory_movements (restock si sube, adjustment si baja) en la misma transacción — atómico, revierte todo si algo falla. Requiere sesión de administrador (is_admin()) validado adentro de la función, no solo en la capa de aplicación.';

REVOKE ALL ON FUNCTION public.admin_set_tshirt_variant_stock FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_tshirt_variant_stock TO authenticated;


-- ============================================================
-- 2. admin_tshirt_variant_stock (vista de listado)
-- ============================================================
CREATE VIEW public.admin_tshirt_variant_stock
WITH (security_invoker = true) AS
SELECT
  tv.id AS variant_id,
  tv.tshirt_id,
  t.name AS tshirt_name,
  t.reference AS tshirt_reference,
  tv.color,
  tv.size,
  img.url AS image_url,
  tvs.on_hand,
  tvs.reserved,
  (tvs.on_hand - tvs.reserved) AS available,
  (tvs.id IS NOT NULL) AS is_managed,
  tvs.updated_at AS stock_updated_at
FROM public.tshirt_variants tv
JOIN public.tshirt t ON t.id = tv.tshirt_id
LEFT JOIN public.tshirt_variant_stock tvs ON tvs.variant_id = tv.id
LEFT JOIN LATERAL (
  SELECT i.url
  FROM public.image i
  WHERE i.tshirt_id = t.id
  ORDER BY i.sequence ASC
  LIMIT 1
) img ON TRUE;

COMMENT ON VIEW public.admin_tshirt_variant_stock IS 'Proyección plana (una fila por variante de camiseta) de tshirt_variants + tshirt + tshirt_variant_stock, para que Admin -> Stock pueda buscar/filtrar/paginar con querys PostgREST normales. security_invoker=true: respeta la RLS real de tshirt_variant_stock (solo admin) para quien consulte la vista — on_hand/reserved/available llegan NULL para cualquiera que no sea admin. is_managed=false y on_hand/reserved/available=NULL representan una variante sin fila en tshirt_variant_stock todavía ("no gestionada", disponibilidad ilimitada para el checkout — ver Fase 1).';

GRANT SELECT ON public.admin_tshirt_variant_stock TO authenticated;

COMMIT;
