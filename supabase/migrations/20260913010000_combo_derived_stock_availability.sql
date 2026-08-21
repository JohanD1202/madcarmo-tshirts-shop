-- ============================================================
-- Migration: disponibilidad dinámica de Combos (derivada de sus
-- componentes reales) — get_combo_availability
-- ============================================================
-- Contexto (ver informe de auditoría "Inventario dinámico de Combos"):
--   Un Combo NUNCA tiene un contador de inventario propio. Su
--   disponibilidad se deriva, en tiempo de lectura, del stock real de sus
--   camisetas (tshirt_variant_stock, resuelta por combo_tshirt_items.color
--   fijo + la talla consultada, ver 20260913000000_combo_tshirt_items_color.sql)
--   y de sus gorras (cap_variant_stock, resuelta por combo_cap_items —
--   independiente de la talla, una gorra siempre tiene una única variante
--   'U'). Fórmula de negocio (aprobada): para un componente con cantidad
--   requerida > 1, stock_combo = FLOOR(stock_componente / cantidad); el
--   Combo completo, para una talla dada, es el MÍNIMO de esos valores entre
--   TODAS sus camisetas (en esa talla) y TODAS sus gorras.
--
--   Por qué "por talla" y no un único número por Combo: un Combo con
--   camisetas ofrece 1..N tallas (combo_sizes). Si la talla M de la
--   camiseta A está agotada pero la L no, el Combo debe seguir vendiéndose
--   en L — nunca agotar el Combo completo por una sola talla agotada (ver
--   requisito de negocio explícito). Un Combo sin ninguna camiseta
--   (combo_sizes vacío) usa el mismo sentinel 'U' que ya usa
--   ComboPurchasePanel.tsx/ComboCard.tsx en el cliente para "no hay talla
--   que elegir" — un único valor de disponibilidad para todo el Combo.
--
--   Mismo contrato exacto que get_tshirt_variant_availability/
--   get_cap_variant_availability (Fase 3/4A, ver
--   20260908000000_public_stock_availability.sql): SECURITY DEFINER,
--   lectura pública mínima (nunca expone on_hand/reserved crudos), usa el
--   mismo umbral global stock_reservation_settings.low_stock_threshold (un
--   único origen de verdad para camisetas, gorras y ahora Combos). A
--   diferencia de esas dos funciones (que simplemente OMITEN una variante
--   no gestionada del resultado), acá SIEMPRE se devuelve una fila por cada
--   talla del Combo consultado — el storefront necesita saber que la talla
--   existe y es potencialmente comprable aunque ningún componente esté
--   gestionado todavía (available = NULL representa "sin límite conocido",
--   igual semántica que "sin fila = disponibilidad ilimitada" que ya usan
--   reserve_tshirt_variant_stock/reserve_cap_variant_stock — nunca se
--   inventa un número).
--
--   Componente "sin configurar" (combo_tshirt_items.color IS NULL) o cuya
--   combinación color+talla no existe como tshirt_variants real: se trata
--   como 0 unidades disponibles para ESE ítem (nunca como "ilimitado" ni
--   como "se ignora") — un Combo con un componente ambiguo/mal configurado
--   jamás debe mostrarse disponible por accidente (ver requisito de
--   negocio: "nunca se pueda vender un Combo si alguno de sus componentes
--   no tiene stock suficiente"). Esto es intencional y debe resolverse
--   editando el Combo en Admin (asignándole el color que falta), no es un
--   bug de esta función.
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

    FOREACH v_size IN ARRAY v_sizes LOOP
      v_min_limit := NULL;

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

      -- ---- Gorras: aplican a cualquier talla (incluido el sentinel 'U'),
      -- una gorra no tiene talla propia que la ligue a las de la camiseta ----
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
          v_min_limit := LEAST(COALESCE(v_min_limit, v_component_limit), v_component_limit);
        END IF;
      END LOOP;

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

COMMENT ON FUNCTION public.get_combo_availability IS 'Disponibilidad dinámica de Combos, derivada en tiempo de lectura del stock real de sus camisetas (tshirt_variant_stock, resuelto por combo_tshirt_items.color + la talla) y gorras (cap_variant_stock, vía combo_cap_items) — un Combo nunca tiene inventario propio. Devuelve una fila por cada talla del Combo (o una única fila con size=''U'' si no incluye camisetas). available=NULL significa "sin límite conocido" (ningún componente está gestionado todavía en *_variant_stock, mismo contrato que reserve_tshirt_variant_stock/reserve_cap_variant_stock); available=N es MIN(FLOOR(stock_componente/cantidad)) entre todos los componentes que sí limitan. Un combo_tshirt_items.color sin fijar (NULL) o cuyo color+talla no existe como variante real cuenta como 0 unidades para ese ítem, nunca como ilimitado. Nunca expone on_hand/reserved crudos.';

REVOKE ALL ON FUNCTION public.get_combo_availability FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_combo_availability TO anon, authenticated;

COMMIT;
