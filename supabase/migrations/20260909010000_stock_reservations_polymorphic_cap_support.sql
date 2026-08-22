-- ============================================================
-- Migration: stock_reservation_items/inventory_movements admiten gorras
-- (Fase 4A)
-- ============================================================
-- Contexto:
--   Fase 1 diseñó stock_reservation_items.variant_id como FK REAL a
--   tshirt_variants(id) a propósito (ver comentario de
--   20260906000000_stock_reservations_schema.sql: "en esta fase no hay
--   polimorfismo que resolver, así que se prefiere la integridad
--   referencial real mientras sea posible"). Ahora SÍ hay polimorfismo
--   (una reserva puede tener líneas de camiseta Y de gorra a la vez, ver
--   especificación sección 3) — una FK real no puede apuntar a dos tablas
--   distintas, así que se reemplaza por el mismo patrón de referencia
--   blanda que ya usa order_items.variant_id (validada en el momento de
--   insertar, dentro de una función SECURITY DEFINER, nunca por una FK).
--
--   inventory_movements.variant_id YA era una referencia blanda desde
--   Fase 1 (a propósito, "pensada para cubrir otros product_type en el
--   futuro") — no necesita ningún cambio de esquema, solo extender su
--   CHECK de product_type.
--
-- Alcance:
--   1. stock_reservation_items: se elimina la FK real de variant_id hacia
--      tshirt_variants (buscada dinámicamente por columna, no por nombre
--      asumido — mismo mecanismo ya usado en este proyecto para
--      constraints sin nombre versionado). product_type_check pasa a
--      admitir 'cap' además de 'tshirt'.
--   2. inventory_movements: product_type_check pasa a admitir 'cap'.
--      variant_id no cambia (ya era blanda).
--   3. transition_stock_reservation (CREATE OR REPLACE, misma firma): el
--      loop sobre las líneas de una reserva ahora lee también
--      product_type y, para 'cap', opera sobre cap_variant_stock en vez
--      de tshirt_variant_stock — mismo algoritmo exacto (bloqueo,
--      descuento con piso GREATEST, registro de inventory_movements con
--      product_type='cap'), simplemente contra la tabla correspondiente.
--      Una misma reserva con líneas mixtas (camiseta + gorra) procesa cada
--      línea contra su propia tabla de stock dentro del mismo loop/misma
--      transacción — ni reserve_tshirt_variant_stock ni
--      reserve_cap_variant_stock ni release_expired_stock_reservations se
--      tocan: heredan el comportamiento nuevo automáticamente porque
--      delegan en esta función.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. stock_reservation_items: variant_id pasa a referencia blanda
-- ============================================================
DO $$
DECLARE
  r RECORD;
  col_attnum SMALLINT;
BEGIN
  SELECT attnum INTO col_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.stock_reservation_items'::regclass AND attname = 'variant_id' AND NOT attisdropped;

  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.stock_reservation_items'::regclass
      AND con.contype = 'f'
      AND col_attnum = ANY (con.conkey)
  LOOP
    EXECUTE format('ALTER TABLE public.stock_reservation_items DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

COMMENT ON COLUMN public.stock_reservation_items.variant_id IS 'Referencia blanda (sin FK) a tshirt_variants.id o cap_variants.id según product_type — mismo patrón que order_items.variant_id. Validada al insertar dentro de prepare_wompi_payment (SECURITY DEFINER), nunca por una FK de esquema: una reserva puede mezclar líneas de camiseta y de gorra, así que no hay una única tabla a la que apuntar con integridad referencial real.';

-- product_type_check: se busca dinámicamente por columna (aunque este SÍ
-- se creó con nombre explícito y conocido en Fase 1, se usa el mismo
-- mecanismo defensivo por consistencia con el resto de esta migración).
DO $$
DECLARE
  r RECORD;
  col_attnum SMALLINT;
BEGIN
  SELECT attnum INTO col_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.stock_reservation_items'::regclass AND attname = 'product_type' AND NOT attisdropped;

  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.stock_reservation_items'::regclass
      AND con.contype = 'c'
      AND col_attnum = ANY (con.conkey)
  LOOP
    EXECUTE format('ALTER TABLE public.stock_reservation_items DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.stock_reservation_items
  ADD CONSTRAINT stock_reservation_items_product_type_check CHECK (product_type IN ('tshirt', 'cap'));


-- ============================================================
-- 2. inventory_movements: product_type admite 'cap'
-- ============================================================
DO $$
DECLARE
  r RECORD;
  col_attnum SMALLINT;
BEGIN
  SELECT attnum INTO col_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.inventory_movements'::regclass AND attname = 'product_type' AND NOT attisdropped;

  FOR r IN
    SELECT con.conname
    FROM pg_constraint con
    WHERE con.conrelid = 'public.inventory_movements'::regclass
      AND con.contype = 'c'
      AND col_attnum = ANY (con.conkey)
  LOOP
    EXECUTE format('ALTER TABLE public.inventory_movements DROP CONSTRAINT %I', r.conname);
  END LOOP;
END $$;

ALTER TABLE public.inventory_movements
  ADD CONSTRAINT inventory_movements_product_type_check CHECK (product_type IN ('tshirt', 'cap'));


-- ============================================================
-- 3. transition_stock_reservation — dispatch tshirt/cap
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
    -- Idempotente: reserva inexistente o ya en estado terminal -> no-op.
    RETURN FALSE;
  END IF;

  -- Una reserva puede mezclar líneas de camiseta y de gorra (ver
  -- especificación Fase 4A, sección 3) — cada línea se procesa contra su
  -- propia tabla de stock según product_type, dentro del mismo loop/misma
  -- transacción.
  FOR v_item IN
    SELECT product_type, variant_id, quantity
    FROM public.stock_reservation_items
    WHERE reservation_id = p_reservation_id
  LOOP
    IF p_new_status = 'consumed' THEN
      -- La venta ocurre acá: on_hand SOLO baja al consumir, nunca al
      -- reservar. Se lee primero el valor actual (bloqueando la fila) para
      -- poder registrar el delta real en inventory_movements, incluso si
      -- GREATEST recorta un escenario patológico de sobreventa.
      IF v_item.product_type = 'cap' THEN
        SELECT on_hand INTO v_old_on_hand
        FROM public.cap_variant_stock
        WHERE variant_id = v_item.variant_id
        FOR UPDATE;

        IF FOUND THEN
          v_new_on_hand := GREATEST(v_old_on_hand - v_item.quantity, 0);

          UPDATE public.cap_variant_stock
          SET on_hand = v_new_on_hand,
              reserved = GREATEST(reserved - v_item.quantity, 0)
          WHERE variant_id = v_item.variant_id;

          IF p_order_id IS NOT NULL THEN
            INSERT INTO public.inventory_movements (
              variant_id, product_type, movement_type, quantity_delta, order_id, reservation_id, note
            ) VALUES (
              v_item.variant_id, 'cap', 'sale', v_new_on_hand - v_old_on_hand, p_order_id, p_reservation_id,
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
      END IF;
    ELSE
      -- released / expired: la unidad nunca salió de on_hand (nunca se
      -- vendió), solo deja de estar bloqueada. Sin inventory_movements.
      IF v_item.product_type = 'cap' THEN
        UPDATE public.cap_variant_stock
        SET reserved = GREATEST(reserved - v_item.quantity, 0)
        WHERE variant_id = v_item.variant_id;
      ELSE
        UPDATE public.tshirt_variant_stock
        SET reserved = GREATEST(reserved - v_item.quantity, 0)
        WHERE variant_id = v_item.variant_id;
      END IF;
    END IF;
  END LOOP;

  UPDATE public.stock_reservations
  SET status = p_new_status
  WHERE id = p_reservation_id;

  RETURN TRUE;
END;
$$;

COMMENT ON FUNCTION public.transition_stock_reservation IS 'Única función que mueve una stock_reservations fuera de active y que toca tshirt_variant_stock/cap_variant_stock.reserved/on_hand por una reserva. Idempotente (no-op si la reserva ya no está active). Procesa cada línea según su product_type (tshirt/cap) — una misma reserva puede mezclar ambos. consumed descuenta on_hand y registra inventory_movements(sale); released/expired solo liberan reserved. Llamada desde finalize_wompi_payment_attempt y release_expired_stock_reservations (ninguna de las dos requirió cambios: heredan el soporte de gorras automáticamente).';

REVOKE ALL ON FUNCTION public.transition_stock_reservation FROM PUBLIC;

COMMIT;
