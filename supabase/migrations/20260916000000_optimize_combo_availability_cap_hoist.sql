-- ============================================================
-- Migration: optimiza get_combo_availability — el límite que aportan las
-- gorras de un Combo ya no se recalcula por cada talla
-- ============================================================
-- Contexto (auditoría de rendimiento de consultas, fase "sin caché"):
--   get_combo_availability (20260913010000_combo_derived_stock_availability.sql)
--   recorre, por cada combo_id, TODAS sus tallas (v_sizes) y, dentro de ESE
--   loop, vuelve a recorrer combo_cap_items completo para calcular el
--   límite que aportan las gorras del Combo. Ese límite NUNCA depende de la
--   talla (una gorra no tiene talla propia que la ligue a las de la
--   camiseta — a diferencia de las camisetas, que sí varían por talla) así
--   que, para un Combo con 5 tallas y 3 gorras, esto recalculaba 15 veces
--   (5×3) lo que matemáticamente son solo 3 lookups reales.
--
--   Esta migración mueve ese cálculo fuera del loop de tallas: se resuelve
--   UNA vez por combo (v_cap_min_limit) y se reutiliza como punto de
--   partida de v_min_limit en cada talla, en vez de recalcularlo. El loop
--   de camisetas (que SÍ depende de la talla, ver v_size <> 'U' más abajo)
--   no cambia.
--
--   100% equivalente en resultado: LEAST/COALESCE es conmutativo y
--   asociativo, así que da igual si el límite de las gorras se pliega antes
--   o después que el de las camisetas — el mínimo final por talla es
--   idéntico. Ningún cambio de contrato (mismos parámetros, misma tabla de
--   retorno, mismo significado de available=NULL/is_out_of_stock/
--   is_low_stock, ver comentario original de la función), ninguna escritura
--   ni lock (sigue STABLE, solo lectura) — solo menos trabajo repetido.
-- ============================================================

BEGIN;

CREATE OR REPLACE FUNCTION public.get_combo_availability(p_combo_ids UUID[])
RETURNS TABLE (combo_id UUID, size TEXT, available INT, is_out_of_stock BOOLEAN, is_low_stock BOOLEAN)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_low_stock_threshold INT;
  v_combo_id            UUID;
  v_sizes               TEXT[];
  v_size                TEXT;
  v_min_limit           INT; -- NULL = todavía sin ningún componente gestionado que limite (= ilimitado)
  v_cap_min_limit       INT; -- límite que aportan las gorras del combo, igual para TODAS sus tallas
  v_component_limit      INT; -- NULL = este componente no limita (no gestionado); nunca NULL para "no aplica"
  v_variant_id           UUID;
  v_on_hand               INT;
  v_reserved              INT;
  v_tshirt_item            RECORD;
  v_cap_item               RECORD;
BEGIN
  SELECT s.low_stock_threshold INTO v_low_stock_threshold
  FROM public.stock_reservation_settings s WHERE s.id = 1;

  FOREACH v_combo_id IN ARRAY p_combo_ids LOOP
    SELECT array_agg(cs.size ORDER BY cs.size) INTO v_sizes
    FROM public.combo_sizes cs WHERE cs.combo_id = v_combo_id;

    -- Combo sin camisetas (combo_sizes vacío): un único pseudo-tamaño 'U',
    -- mismo sentinel que ya usa el cliente (ComboPurchasePanel.tsx).
    IF v_sizes IS NULL OR array_length(v_sizes, 1) IS NULL THEN
      v_sizes := ARRAY['U'];
    END IF;

    -- ---- Gorras: aplican a cualquier talla (incluido el sentinel 'U') y su
    -- límite no depende de la talla consultada — se calcula UNA sola vez
    -- por combo acá, en vez de dentro del loop de tallas de abajo. ----
    v_cap_min_limit := NULL;

    FOR v_cap_item IN
      SELECT cci.cap_id, cci.quantity
      FROM public.combo_cap_items cci
      WHERE cci.combo_id = v_combo_id
    LOOP
      v_variant_id := NULL;

      SELECT cv.id INTO v_variant_id
      FROM public.cap_variants cv WHERE cv.cap_id = v_cap_item.cap_id
      LIMIT 1;

      IF v_variant_id IS NULL THEN
        v_component_limit := 0; -- defensivo: una gorra siempre debería tener su variante 'U'
      ELSE
        SELECT cvs.on_hand, cvs.reserved INTO v_on_hand, v_reserved
        FROM public.cap_variant_stock cvs WHERE cvs.variant_id = v_variant_id;

        IF NOT FOUND THEN
          v_component_limit := NULL;
        ELSE
          v_component_limit := FLOOR((v_on_hand - v_reserved)::NUMERIC / v_cap_item.quantity);
        END IF;
      END IF;

      IF v_component_limit IS NOT NULL THEN
        v_cap_min_limit := LEAST(COALESCE(v_cap_min_limit, v_component_limit), v_component_limit);
      END IF;
    END LOOP;

    FOREACH v_size IN ARRAY v_sizes LOOP
      v_min_limit := v_cap_min_limit;

      -- ---- Camisetas: solo restringen tallas reales, nunca el sentinel 'U'
      -- (un Combo con el sentinel 'U' no tiene ninguna camiseta) ----
      IF v_size <> 'U' THEN
        FOR v_tshirt_item IN
          SELECT cti.tshirt_id, cti.color, cti.quantity
          FROM public.combo_tshirt_items cti
          WHERE cti.combo_id = v_combo_id
        LOOP
          IF v_tshirt_item.color IS NULL THEN
            v_component_limit := 0;
          ELSE
            v_variant_id := NULL;

            SELECT tv.id INTO v_variant_id
            FROM public.tshirt_variants tv
            WHERE tv.tshirt_id = v_tshirt_item.tshirt_id
              AND tv.color = v_tshirt_item.color
              AND tv.size = v_size;

            IF v_variant_id IS NULL THEN
              -- El color fijado por el Combo no tiene esa talla como
              -- variante real: nunca disponible en esa talla.
              v_component_limit := 0;
            ELSE
              SELECT tvs.on_hand, tvs.reserved INTO v_on_hand, v_reserved
              FROM public.tshirt_variant_stock tvs WHERE tvs.variant_id = v_variant_id;

              IF NOT FOUND THEN
                v_component_limit := NULL; -- no gestionada = ilimitada
              ELSE
                v_component_limit := FLOOR((v_on_hand - v_reserved)::NUMERIC / v_tshirt_item.quantity);
              END IF;
            END IF;
          END IF;

          IF v_component_limit IS NOT NULL THEN
            v_min_limit := LEAST(COALESCE(v_min_limit, v_component_limit), v_component_limit);
          END IF;
        END LOOP;
      END IF;

      combo_id := v_combo_id;
      size := v_size;
      available := v_min_limit; -- NULL = ilimitado (ningún componente gestionado todavía)
      is_out_of_stock := (v_min_limit IS NOT NULL AND v_min_limit <= 0);
      is_low_stock := (v_min_limit IS NOT NULL AND v_min_limit > 0 AND v_min_limit < v_low_stock_threshold);
      RETURN NEXT;
    END LOOP;
  END LOOP;
END;
$$;

COMMENT ON FUNCTION public.get_combo_availability IS 'Disponibilidad dinámica de Combos, derivada en tiempo de lectura del stock real de sus camisetas (tshirt_variant_stock, resuelto por combo_tshirt_items.color + la talla) y gorras (cap_variant_stock, vía combo_cap_items) — un Combo nunca tiene inventario propio. Devuelve una fila por cada talla del Combo (o una única fila con size=''U'' si no incluye camisetas). available=NULL significa "sin límite conocido" (ningún componente está gestionado todavía en *_variant_stock, mismo contrato que reserve_tshirt_variant_stock/reserve_cap_variant_stock); available=N es MIN(FLOOR(stock_componente/cantidad)) entre todos los componentes que sí limitan. Un combo_tshirt_items.color sin fijar (NULL) o cuyo color+talla no existe como variante real cuenta como 0 unidades para ese ítem, nunca como ilimitado. Nunca expone on_hand/reserved crudos. El límite de las gorras se calcula una sola vez por combo (no por talla, ver 20260916000000_optimize_combo_availability_cap_hoist.sql) porque no depende de la talla consultada.';

REVOKE ALL ON FUNCTION public.get_combo_availability FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_combo_availability TO anon, authenticated;

COMMIT;
