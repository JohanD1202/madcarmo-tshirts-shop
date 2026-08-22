-- ============================================================
-- Migration: infraestructura de inventario y reservas — funciones (Fase 1)
-- ============================================================
-- Contexto:
--   Ver 20260906000000_stock_reservations_schema.sql para las tablas. Esta
--   migración agrega las tres funciones que operan sobre ellas. Ninguna
--   se llama todavía desde prepare_wompi_payment/finalize_wompi_payment_attempt
--   — eso ocurre en la migración de integración siguiente
--   (20260906020000), que sí las invoca dentro del flujo real de
--   checkout/Wompi.
--
-- Alcance:
--   1. reserve_tshirt_variant_stock(variant_id, quantity): intenta
--      reservar atómicamente. UPDATE ... WHERE en una sola sentencia
--      (nunca SELECT + UPDATE separados) — la fila se bloquea y
--      re-evalúa su condición en un solo paso, sin ventana de carrera
--      entre leer y escribir. Si la variante NO tiene fila en
--      tshirt_variant_stock, se trata como no rastreada todavía =
--      disponibilidad ilimitada (retorna TRUE sin reservar nada) — ver
--      comentario de activación de stock en la migración de esquema.
--   2. transition_stock_reservation(reservation_id, new_status, order_id):
--      única función que mueve una reserva de active a consumed/released/
--      expired, y la única que toca tshirt_variant_stock.reserved /
--      on_hand fuera de la reserva misma. Reutilizada por
--      finalize_wompi_payment_attempt (consumed/released) y por
--      release_expired_stock_reservations (expired) — evita triplicar la
--      lógica atómica. Idempotente: si la reserva ya no está en active,
--      no hace nada y retorna FALSE (permite "liberar dos veces" o
--      "consumir una ya expirada" sin error, con no-op).
--      - consumed: descuenta on_hand Y reserved (la venta ocurre acá,
--        nunca antes). Usa GREATEST(...,0) como piso de seguridad —
--        nunca puede violar on_hand >= 0 ni lanzar excepción, incluso en
--        un escenario patológico de sobreventa (ver migración de
--        integración para la política de "pago aprobado siempre se
--        cobra/registra, la reserva es solo protección durante el
--        checkout, no una promesa absoluta post-aprobación" — excepto en
--        el caso explícito de reserva ya expirada/liberada ANTES de la
--        aprobación, que se maneja aparte en finalize_wompi_payment_attempt
--        sin llamar a esta función). Genera un inventory_movements
--        'sale' por línea cuando se pasa p_order_id.
--      - released/expired: solo revierte reserved (on_hand nunca se tocó
--        para una reserva que nunca se vendió) — sin movimiento de
--        inventario (la unidad simplemente vuelve a estar disponible).
--   3. release_expired_stock_reservations(): recorre reservas active con
--      expires_at < NOW(), usando FOR UPDATE SKIP LOCKED para no bloquear
--      ni competir con una liberación/consumo concurrente de la misma
--      reserva (ej. finalize_wompi_payment_attempt procesando un webhook
--      tardío al mismo tiempo). Sin scheduler propio: pensada para
--      invocarse desde un cron externo (pg_cron si se habilita, o
--      cualquier job de backend) — ver instrucciones de despliegue.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. reserve_tshirt_variant_stock
-- ============================================================
CREATE OR REPLACE FUNCTION public.reserve_tshirt_variant_stock(
  p_variant_id UUID,
  p_quantity   INT
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_rows INT;
BEGIN
  IF p_quantity IS NULL OR p_quantity <= 0 THEN
    RAISE EXCEPTION 'reserve_tshirt_variant_stock: la cantidad debe ser mayor a cero';
  END IF;

  -- Única sentencia atómica: el UPDATE bloquea la fila y re-evalúa la
  -- condición de disponibilidad en el mismo paso — sin ventana de carrera
  -- entre "leer cuánto hay" y "escribir la reserva" (dos solicitudes
  -- concurrentes sobre la última unidad serializan acá, nunca ambas pasan).
  UPDATE public.tshirt_variant_stock
  SET reserved = reserved + p_quantity
  WHERE variant_id = p_variant_id
    AND on_hand - reserved >= p_quantity;

  GET DIAGNOSTICS v_rows = ROW_COUNT;

  IF v_rows = 1 THEN
    RETURN TRUE;
  END IF;

  -- El UPDATE no afectó ninguna fila: o bien la variante no tiene fila de
  -- stock todavía (no rastreada = disponibilidad ilimitada, ver
  -- comentario de activación en la migración de esquema), o bien sí tiene
  -- fila pero no alcanza la cantidad pedida (debe fallar).
  IF EXISTS (SELECT 1 FROM public.tshirt_variant_stock WHERE variant_id = p_variant_id) THEN
    RETURN FALSE;
  END IF;

  RETURN TRUE;
END;
$$;

COMMENT ON FUNCTION public.reserve_tshirt_variant_stock IS 'Reserva atómica de stock para una variante de camiseta. TRUE si se reservó (o si la variante no está rastreada todavía = ilimitada); FALSE si está rastreada y no alcanza. Llamada exclusivamente desde prepare_wompi_payment, dentro de la misma transacción del checkout.';

REVOKE ALL ON FUNCTION public.reserve_tshirt_variant_stock FROM PUBLIC;
-- Sin GRANT a anon/authenticated/service_role: solo se invoca desde
-- dentro de otra función SECURITY DEFINER (prepare_wompi_payment), nunca
-- directamente por RPC del cliente ni del webhook.


-- ============================================================
-- 2. transition_stock_reservation
-- ============================================================
CREATE OR REPLACE FUNCTION public.transition_stock_reservation(
  p_reservation_id UUID,
  p_new_status     TEXT,
  p_order_id       UUID DEFAULT NULL
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_status        TEXT;
  v_item          RECORD;
  v_old_on_hand   INT;
  v_new_on_hand   INT;
BEGIN
  IF p_new_status NOT IN ('consumed', 'released', 'expired') THEN
    RAISE EXCEPTION 'transition_stock_reservation: % no es un estado destino válido', p_new_status;
  END IF;

  -- Bloquea la reserva ANTES de decidir nada: si release_expired_stock_reservations
  -- o esta misma función (para otra reserva) están tocando esta fila al
  -- mismo tiempo, una de las dos transacciones espera acá y luego relee
  -- el estado ya actualizado — nunca ambas actúan sobre la misma reserva.
  SELECT status INTO v_status
  FROM public.stock_reservations
  WHERE id = p_reservation_id
  FOR UPDATE;

  IF NOT FOUND OR v_status <> 'active' THEN
    -- Idempotente: reserva inexistente o ya en estado terminal (incluido
    -- el mismo p_new_status que ya se aplicó antes) -> no-op, sin error.
    -- Cubre "liberar dos veces" / "consumir una ya expirada/liberada".
    RETURN FALSE;
  END IF;

  FOR v_item IN
    SELECT variant_id, quantity
    FROM public.stock_reservation_items
    WHERE reservation_id = p_reservation_id
  LOOP
    IF p_new_status = 'consumed' THEN
      -- La venta ocurre acá: on_hand SOLO baja al consumir, nunca al
      -- reservar (ver sección 20 de la especificación). Se lee primero el
      -- valor actual (bloqueando la fila) para poder registrar el delta
      -- real en inventory_movements, incluso si GREATEST recorta un
      -- escenario patológico de sobreventa.
      SELECT on_hand INTO v_old_on_hand
      FROM public.tshirt_variant_stock
      WHERE variant_id = v_item.variant_id
      FOR UPDATE;

      IF FOUND THEN
        v_new_on_hand := GREATEST(v_old_on_hand - v_item.quantity, 0);

        UPDATE public.tshirt_variant_stock
        SET on_hand = v_new_on_hand,
            reserved = GREATEST(reserved - v_item.quantity, 0)
        WHERE variant_id = v_item.variant_id;

        IF p_order_id IS NOT NULL THEN
          INSERT INTO public.inventory_movements (
            variant_id, product_type, movement_type, quantity_delta, order_id, reservation_id, note
          ) VALUES (
            v_item.variant_id, 'tshirt', 'sale', v_new_on_hand - v_old_on_hand, p_order_id, p_reservation_id,
            CASE WHEN v_old_on_hand - v_item.quantity < 0
              THEN 'Sobreventa: on_hand no alcanzaba para cubrir la cantidad reservada al momento de aprobar el pago'
              ELSE NULL
            END
          );
        END IF;
      END IF;
      -- Si la variante ya no tiene fila de stock (caso extremo: se borró
      -- después de crear la reserva), no hay on_hand que descontar ni
      -- movimiento que registrar — la reserva igual se marca consumed
      -- más abajo, coherente con "el pago aprobado siempre se honra".
    ELSE
      -- released / expired: la unidad nunca salió de on_hand (nunca se
      -- vendió), solo deja de estar bloqueada. Sin inventory_movements.
      UPDATE public.tshirt_variant_stock
      SET reserved = GREATEST(reserved - v_item.quantity, 0)
      WHERE variant_id = v_item.variant_id;
    END IF;
  END LOOP;

  UPDATE public.stock_reservations
  SET status = p_new_status
  WHERE id = p_reservation_id;

  RETURN TRUE;
END;
$$;

COMMENT ON FUNCTION public.transition_stock_reservation IS 'Única función que mueve una stock_reservations fuera de active y que toca tshirt_variant_stock.reserved/on_hand por una reserva. Idempotente (no-op si la reserva ya no está active). consumed descuenta on_hand y registra inventory_movements(sale); released/expired solo liberan reserved. Llamada desde finalize_wompi_payment_attempt y release_expired_stock_reservations.';

REVOKE ALL ON FUNCTION public.transition_stock_reservation FROM PUBLIC;
-- Sin GRANT directo a ningún rol de PostgREST: se invoca desde dentro de
-- finalize_wompi_payment_attempt (service_role) y desde
-- release_expired_stock_reservations (más abajo, service_role también).


-- ============================================================
-- 3. release_expired_stock_reservations
-- ============================================================
CREATE OR REPLACE FUNCTION public.release_expired_stock_reservations()
RETURNS TABLE (released_reservation_id UUID)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_reservation_id UUID;
BEGIN
  FOR v_reservation_id IN
    SELECT id
    FROM public.stock_reservations
    WHERE status = 'active' AND expires_at < NOW()
    -- SKIP LOCKED: si otra transacción (ej. finalize_wompi_payment_attempt
    -- procesando un webhook justo en este instante) ya tiene esta fila
    -- bloqueada, se omite en esta pasada en vez de esperar — se procesará
    -- en la siguiente ejecución del job si sigue expirada y activa.
    FOR UPDATE SKIP LOCKED
  LOOP
    IF public.transition_stock_reservation(v_reservation_id, 'expired') THEN
      released_reservation_id := v_reservation_id;
      RETURN NEXT;
    END IF;
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.release_expired_stock_reservations IS 'Libera todas las stock_reservations activas cuyo expires_at ya pasó. Segura ante ejecución concurrente/repetida (SKIP LOCKED + transition_stock_reservation idempotente). Sin scheduler propio: pensada para invocarse periódicamente desde pg_cron (si se habilita en este proyecto Supabase) o cualquier job de backend. No se agenda automáticamente en esta migración.';

REVOKE ALL ON FUNCTION public.release_expired_stock_reservations FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.release_expired_stock_reservations TO service_role;

COMMIT;
