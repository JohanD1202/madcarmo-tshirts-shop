-- ============================================================
-- Migration: fix "column reference variant_id is ambiguous" en
-- admin_set_tshirt_variant_stock
-- ============================================================
-- Causa raíz:
--   admin_set_tshirt_variant_stock (20260907000000_admin_stock_management.sql)
--   está declarada RETURNS TABLE (variant_id UUID, on_hand INT, reserved
--   INT, available INT, movement_id UUID). En PL/pgSQL, las columnas de un
--   RETURNS TABLE se vuelven variables OUT dentro del propio namespace de
--   la función — así que `variant_id` no es solo el nombre de una columna
--   de salida, también es una variable viva durante todo el cuerpo.
--
--   Eso es inofensivo en casi todo el cuerpo porque cada referencia real
--   usa `p_variant_id` (el parámetro) o una columna calificada con alias
--   de tabla (`tvs.variant_id`) — nunca el identificador `variant_id` a
--   secas. La única excepción es:
--
--     INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved)
--     VALUES (p_variant_id, 0, 0)
--     ON CONFLICT (variant_id) DO NOTHING;
--
--   La lista de columnas de un INSERT y el lado izquierdo de un
--   `UPDATE ... SET columna = valor` son posiciones puramente de
--   "column-list": Postgres las resuelve directo contra la tabla destino,
--   sin pasar por el mecanismo de sustitución de variables de PL/pgSQL, así
--   que ninguna de esas dos posiciones es ambigua (se auditaron todas las
--   demás sentencias de la función: SELECT...INTO, WHERE, UPDATE...SET,
--   RETURN QUERY — todas usan p_/v_ o alias de tabla, ninguna tiene este
--   problema). El destino del conflicto en `ON CONFLICT (columna)`, en
--   cambio, SÍ se analiza como una posición de expresión (permite cosas
--   como `ON CONFLICT (lower(columna))`), así que ahí SÍ corre la misma
--   resolución de identificadores que usa cualquier expresión — y ahí
--   `variant_id` sí es ambiguo entre la variable OUT y la columna real de
--   tshirt_variant_stock. Y esa posición no admite calificarla con un
--   alias de tabla (`ON CONFLICT (tvs.variant_id)` no es sintaxis válida).
--
-- Fix:
--   Reemplazar el destino de conflicto por nombre de constraint
--   (`ON CONFLICT ON CONSTRAINT ...`), que nunca pasa por resolución de
--   identificador de columna/variable — el nombre de una constraint no
--   puede colisionar con una variable PL/pgSQL. La constraint referenciada
--   es la UNIQUE que ya respalda `tshirt_variant_stock.variant_id`, creada
--   automáticamente por Postgres en 20260906000000_stock_reservations_schema.sql
--   a partir de la columna `variant_id UUID NOT NULL UNIQUE REFERENCES ...`
--   (constraint inline de una sola columna): Postgres nombra ese tipo de
--   constraint siempre `{tabla}_{columna}_key`, mismo patrón determinista
--   que este proyecto ya asume en otras migraciones (ej.
--   payment_attempts_status_check) — acá es
--   `tshirt_variant_stock_variant_id_key`.
--
--   Ningún otro cambio: misma firma (mismos parámetros, mismo
--   RETURNS TABLE), mismo cuerpo salvo esa línea, mismos GRANT/REVOKE,
--   mismo SECURITY DEFINER + validación de is_admin() adentro, misma
--   protección on_hand >= reserved, mismo registro de inventory_movements,
--   misma unificación inicializar/editar, mismo comportamiento delta=0
--   sin movimiento, misma atomicidad (sigue siendo una única sentencia
--   INSERT ... ON CONFLICT, sin ventana de carrera). No se toca
--   tshirt_variant_stock, reserve_tshirt_variant_stock,
--   transition_stock_reservation, prepare_wompi_payment,
--   finalize_wompi_payment_attempt, ni la vista admin_tshirt_variant_stock.
-- ============================================================

BEGIN;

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
  --
  -- ON CONFLICT ON CONSTRAINT (no ON CONFLICT (variant_id)): ver cabecera
  -- de esta migración — un destino de conflicto por lista de columnas cae
  -- en la misma resolución de identificadores que una expresión, y ahí
  -- `variant_id` colisiona con la variable OUT de RETURNS TABLE. El
  -- nombre de una constraint nunca es ambiguo de esa forma.
  INSERT INTO public.tshirt_variant_stock (variant_id, on_hand, reserved)
  VALUES (p_variant_id, 0, 0)
  ON CONFLICT ON CONSTRAINT tshirt_variant_stock_variant_id_key DO NOTHING;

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

COMMENT ON FUNCTION public.admin_set_tshirt_variant_stock IS 'Única forma de modificar tshirt_variant_stock.on_hand desde Admin -> Stock. Inicializa la fila si la variante no estaba gestionada todavía. Nunca permite on_hand < reserved. reserved NUNCA es parámetro: administrado exclusivamente por el sistema de reservas (Fase 1). Registra inventory_movements (restock si sube, adjustment si baja) en la misma transacción — atómico, revierte todo si algo falla. Requiere sesión de administrador (is_admin()) validado adentro de la función, no solo en la capa de aplicación. ON CONFLICT ON CONSTRAINT (no ON CONFLICT (variant_id)): ver 20260907010000_fix_admin_set_tshirt_variant_stock_ambiguity.sql — evita que `variant_id` se resuelva ambiguamente contra la variable OUT del mismo nombre que genera RETURNS TABLE.';

-- Mismos GRANT/REVOKE exactos que la definición original — CREATE OR
-- REPLACE con idéntica firma ya los preserva tal cual, pero se redeclaran
-- explícitamente por consistencia con el resto de las migraciones de este
-- proyecto (ver 20260903000000_fix_prepare_wompi_payment_uuid_search_path.sql).
REVOKE ALL ON FUNCTION public.admin_set_tshirt_variant_stock FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.admin_set_tshirt_variant_stock TO authenticated;

COMMIT;
