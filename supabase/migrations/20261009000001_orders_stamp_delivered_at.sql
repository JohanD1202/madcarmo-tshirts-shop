-- ============================================================
-- Migration: sellar orders.delivered_at en la transición a 'delivered'
-- ============================================================
-- Contexto:
--   orders.delivered_at existe desde 20260802000000, pero SOLO se
--   backfilleó una vez (desde order_status_history) en esa migración. El
--   código que cambia el estado de un pedido (updateOrderStatus en
--   lib/services/orders_service.ts) nunca lo escribe, y no hay trigger que
--   lo haga. Resultado: todo pedido llevado a 'delivered' después de
--   20260802000000 tiene delivered_at = NULL.
--
--   El sistema de devoluciones (20261009000000) calcula la ventana de
--   solicitud como "5 días hábiles desde delivered_at"
--   (within_business_days). Con delivered_at NULL esa función devuelve
--   FALSE y un pedido recién entregado aparece con el plazo YA VENCIDO.
--
--   Esta migración registra delivered_at AUTOMÁTICAMENTE en el momento
--   exacto de la transición a 'delivered' — no se deriva de created_at,
--   paid_at, fecha de envío, ni de ninguna otra fecha:
--     1. Trigger BEFORE INSERT/UPDATE OF status en orders: cuando el
--        pedido entra a 'delivered' y delivered_at sigue NULL, lo fija a
--        now(). Idempotente: si ya tiene valor no lo toca (no se puede
--        "re-entregar" y mover el plazo). Cubre TODA vía de cambio de
--        estado (Panel Admin hoy, cualquier otra futura).
--     2. Backfill de los pedidos ya 'delivered' con delivered_at NULL,
--        usando order_status_history (la MISMA fuente confiable que usó
--        20260802000000): el primer instante en que el pedido alcanzó
--        'delivered' es un dato real, no una suposición.
--
--   Alcance acotado a delivered_at: no toca ninguna otra columna, regla de
--   negocio ni flujo de estados. Solo deja de perder un dato que el
--   esquema ya esperaba tener.
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. Trigger: sella delivered_at en la transición a 'delivered'
-- ------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.stamp_order_delivered_at()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  -- Solo al ENTRAR a 'delivered' (INSERT ya en ese estado, o UPDATE que lo
  -- cambia). Nunca sobrescribe un sello ya puesto: el plazo de devolución
  -- se ancla a la PRIMERA vez que el pedido quedó entregado. El guard
  -- TG_OP = 'INSERT' evita evaluar OLD en un INSERT.
  IF NEW.status = 'delivered'
     AND (TG_OP = 'INSERT' OR OLD.status IS DISTINCT FROM 'delivered')
     AND NEW.delivered_at IS NULL THEN
    NEW.delivered_at := now();
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.stamp_order_delivered_at IS 'Fija orders.delivered_at con now() en el instante exacto en que el pedido entra a delivered (INSERT ya en él o UPDATE que lo cambia). Idempotente: no sobrescribe un sello existente. delivered_at ancla la ventana de solicitud de devolución (within_business_days, ver 20261009000000).';

DROP TRIGGER IF EXISTS orders_stamp_delivered_at ON public.orders;
CREATE TRIGGER orders_stamp_delivered_at
BEFORE INSERT OR UPDATE OF status ON public.orders
FOR EACH ROW
EXECUTE FUNCTION public.stamp_order_delivered_at();

-- ------------------------------------------------------------
-- 2. Backfill de lo que se perdió entre 20260802000000 y ahora
-- ------------------------------------------------------------
-- Misma fuente y criterio que el backfill original (20260802000000):
-- primer registro de 'delivered' en el historial de estados.
UPDATE public.orders o
SET delivered_at = h.first_at
FROM (
  SELECT order_id, MIN(created_at) AS first_at
  FROM public.order_status_history
  WHERE status = 'delivered'
  GROUP BY order_id
) h
WHERE h.order_id = o.id
  AND o.status = 'delivered'
  AND o.delivered_at IS NULL;

-- Red de seguridad: si algún pedido quedó 'delivered' sin ninguna fila
-- 'delivered' en el historial (no debería pasar — el trigger
-- log_order_status_history la escribe siempre), se usa updated_at como
-- mejor aproximación disponible en vez de dejar NULL (que la app leería
-- como "plazo vencido").
UPDATE public.orders
SET delivered_at = updated_at
WHERE status = 'delivered' AND delivered_at IS NULL;

COMMIT;
