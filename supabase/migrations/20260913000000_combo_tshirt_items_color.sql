-- ============================================================
-- Migration: combo_tshirt_items admite un color fijo por camiseta
-- ============================================================
-- Contexto (auditoría previa a esta migración, ver informe de "Inventario
-- dinámico de Combos"):
--   combo_tshirt_items (20260829000000_combos.sql) es (id, combo_id,
--   tshirt_id, quantity) — SIN color. tshirt_variants (la unidad real de
--   inventario de una camiseta) es (tshirt_id, color, size): una camiseta
--   puede tener varios colores, cada uno con su propio stock por talla (ver
--   BulkVariantsPicker.tsx / TshirtVariantsManager.tsx). Sin esta columna,
--   "cuánto stock aporta la camiseta A al Combo, talla M" es ambiguo
--   cuando la camiseta A tiene más de un color: no hay forma de saber
--   contra qué fila de tshirt_variant_stock calcular disponibilidad ni
--   contra cuál reservar al vender el Combo.
--
--   Decisión de negocio (aprobada explícitamente, no asumida): un Combo fija
--   UN color específico por cada camiseta que incluye — igual que ya fija
--   una talla compartida vía combo_sizes. Dos Combos distintos pueden
--   incluir la misma camiseta en colores distintos sin conflicto
--   (combo_tshirt_items sigue siendo UNIQUE por combo_id+tshirt_id, no por
--   color: una camiseta aparece como máximo una vez POR Combo, con el color
--   que ese Combo eligió).
--
-- Alcance:
--   1. `color`: TEXT NULLABLE a nivel de esquema (no NOT NULL). Mismo
--      criterio que el resto de este proyecto para "campo obligatorio de
--      negocio, no de esquema" (ver combo_categories/combo_tshirt_items en
--      20260830000000_combo_gender_categories_tags.sql: "la obligatoriedad
--      se exige en la capa de aplicación, no con un mínimo/NOT NULL forzado
--      en la base de datos"): no existe forma segura de backfillear un
--      color real para filas de combo_tshirt_items que ya existan hoy (no
--      hay ninguna señal en el esquema de cuál sería el color correcto), así
--      que un NOT NULL acá rompería esta migración o inventaría datos falsos
--      para Combos ya creados. En su lugar:
--        - El panel de Admin (ComboProductsPicker, tarea de UI separada,
--          fuera de alcance de esta migración) debe exigirlo para
--          crear/editar un Combo con camisetas a partir de ahora.
--        - La función de disponibilidad derivada (ver migración siguiente,
--          get_combo_availability) trata `color IS NULL` como "componente
--          sin configurar" = disponible 0 (agotado) para ese ítem, NUNCA
--          como "cualquier color sirve" — un Combo con un color sin fijar
--          jamás debe mostrarse disponible por accidente (ver requisito de
--          negocio: "nunca se pueda vender un Combo si alguno de sus
--          componentes no tiene stock suficiente" — un componente
--          ambiguo/sin configurar no tiene, por definición, stock
--          verificable).
--   2. Trigger de validación liviana (BEFORE INSERT OR UPDATE): si `color`
--      viene con un valor, debe ser un color REAL de esa camiseta (existe al
--      menos una fila en tshirt_variants con ese tshirt_id+color) — atrapa
--      errores de tipeo del admin en el momento de guardar, sin intentar
--      validar acá que exista stock para cada talla del combo_sizes del
--      Combo (esa validación cruzada vive en la capa de aplicación, mismo
--      criterio que "el Combo debe tener al menos un item": combo_sizes y
--      combo_tshirt_items se guardan en pasos separados, un trigger acá no
--      podría satisfacerla de forma consistente en todos los flujos de
--      guardado).
-- ============================================================

BEGIN;

ALTER TABLE public.combo_tshirt_items
  ADD COLUMN color TEXT;

COMMENT ON COLUMN public.combo_tshirt_items.color IS 'Color específico de tshirt_variants que este Combo fija para esta camiseta (NULLABLE a nivel de esquema, obligatorio a nivel de aplicación al crear/editar un Combo con camisetas desde Admin). NULL = "sin configurar": get_combo_availability lo trata como 0 unidades disponibles para este ítem, nunca como "cualquier color". Ver 20260913000000_combo_tshirt_items_color.sql para el razonamiento completo.';

CREATE OR REPLACE FUNCTION public.enforce_combo_tshirt_item_color()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.color IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM public.tshirt_variants tv
    WHERE tv.tshirt_id = NEW.tshirt_id AND tv.color = NEW.color
  ) THEN
    RAISE EXCEPTION 'combo_tshirt_items: "%" no es un color existente de esa camiseta (tshirt_id %)', NEW.color, NEW.tshirt_id;
  END IF;

  RETURN NEW;
END;
$$;

COMMENT ON FUNCTION public.enforce_combo_tshirt_item_color IS 'BEFORE INSERT OR UPDATE en combo_tshirt_items: si color no es NULL, debe ser un color real (existir en tshirt_variants) de la camiseta referenciada. No valida que exista stock ni que cubra todas las tallas del combo_sizes del Combo — eso es responsabilidad de la capa de aplicación al guardar el formulario completo.';

DROP TRIGGER IF EXISTS combo_tshirt_items_enforce_color ON public.combo_tshirt_items;

CREATE TRIGGER combo_tshirt_items_enforce_color
BEFORE INSERT OR UPDATE ON public.combo_tshirt_items
FOR EACH ROW
EXECUTE FUNCTION public.enforce_combo_tshirt_item_color();

COMMIT;
