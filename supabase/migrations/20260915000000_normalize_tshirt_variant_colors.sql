-- ============================================================
-- Migration: normalización de color en tshirt_variants + protección
-- permanente contra colores duplicados por casing/espacios
-- ============================================================
-- Contexto:
--   tshirt_variants tiene UNA FILA POR COMBINACIÓN (tshirt_id, color, size)
--   — no una fila por color. La causa raíz de "Negro" apareciendo duplicado
--   (ej. MDC-0134/0135/0136) fue que DEFAULT_TSHIRT_CREATE_COLORS
--   (lib/constants/tshirt_defaults.ts) guardaba colores en minúscula
--   ('negro') mientras el resto del selector de variantes (paleta de
--   colores conocidos, modal "Otro color") siempre normaliza a Title Case
--   vía formatColorName ('Negro'). Cuando después se editaba esa camiseta y
--   se agregaba una talla nueva al mismo grupo de color, la fila nueva se
--   guardaba con la cadena YA normalizada ('Negro') mientras las filas
--   viejas seguían en minúscula ('negro') — dos cadenas de color distintas
--   para el mismo tshirt_id, con las tallas repartidas entre ambas. Ninguna
--   validación existente lo detectaba porque todas comparan color de forma
--   case-insensitive para evitar repetir una MISMA talla, pero ninguna
--   reconciliaba la cadena cruda ya guardada.
--
--   La corrección de la aplicación (ver createTshirtAction/addVariantAction
--   en admin_tshirts_actions.ts, createTshirtsBulkAction en
--   admin_tshirts_bulk_actions.ts, bulkUpdateTshirtsAction en
--   admin_tshirts_bulk_edit_actions.ts, y el fix de
--   DEFAULT_TSHIRT_CREATE_COLORS) ya normaliza con formatColorName antes de
--   guardar en los 4 puntos de escritura existentes. Esta migración agrega
--   la misma garantía a nivel de base de datos, para que TAMBIÉN cubra
--   cualquier inserción directa, una RPC futura, o cualquier otra vía que
--   no pase por esos 4 puntos — "no depender únicamente del frontend".
--
--   Por qué el índice único NO es simplemente (tshirt_id, color): el modelo
--   real es una fila por talla, así que un mismo color legítimamente tiene
--   varias filas (una por talla) para el mismo tshirt_id — un índice único
--   sobre (tshirt_id, color) rompería eso. El índice correcto es
--   (tshirt_id, color, size); para que ESO efectivamente impida que "Negro"
--   y "negro" convivan como colores "distintos" (que es el bug real), el
--   trigger de abajo normaliza `color` en cada INSERT/UPDATE ANTES de que
--   el índice lo vea, así dos cadenas que representan el mismo color nunca
--   pueden coexistir en la tabla.
-- ============================================================

BEGIN;

-- Equivalente SQL de formatColorName (lib/utils/format_color_name.ts):
-- recorta espacios externos, colapsa espacios internos repetidos a uno
-- solo, y aplica Title Case (initcap ya capitaliza la primera letra de
-- cada palabra separada por espacio y pone el resto en minúscula, mismo
-- comportamiento que el .map() de la versión TS). IMMUTABLE: función pura,
-- sin acceso a la base — habilita su uso en el índice/trigger sin costo.
CREATE OR REPLACE FUNCTION public.normalize_tshirt_color(input text)
RETURNS text
LANGUAGE sql
IMMUTABLE
AS $$
  SELECT initcap(regexp_replace(btrim(input), '\s+', ' ', 'g'));
$$;

COMMENT ON FUNCTION public.normalize_tshirt_color(text) IS 'Forma canónica de un nombre de color para tshirt_variants.color — equivalente SQL de formatColorName (lib/utils/format_color_name.ts). Única fuente de verdad de "cómo se ve un color guardado", usada tanto para corregir datos existentes como por el trigger que protege escrituras futuras.';

-- Corrige los datos ya afectados (MDC-0134/0135/0136 y cualquier otra fila
-- con casing/espacios inconsistentes que no se haya detectado explícita-
-- mente en la auditoría) — UPDATE puro sobre la columna color, nunca borra
-- ni recrea filas: conserva id, stock (tshirt_variant_stock referencia por
-- variant_id, sin FK, así que no se ve afectado), inventory_movements, y no
-- toca order_items ni stock_reservation_items (confirmado sin filas para
-- las variantes afectadas antes de esta migración).
UPDATE public.tshirt_variants
SET color = public.normalize_tshirt_color(color)
WHERE color <> public.normalize_tshirt_color(color);

-- Trigger: protección permanente para cualquier inserción/actualización
-- futura, sin importar la vía (aplicación, carga masiva, una RPC nueva, un
-- insert directo).
CREATE OR REPLACE FUNCTION public.tshirt_variants_normalize_color()
RETURNS TRIGGER
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.color := public.normalize_tshirt_color(NEW.color);
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_tshirt_variants_normalize_color ON public.tshirt_variants;
CREATE TRIGGER trg_tshirt_variants_normalize_color
  BEFORE INSERT OR UPDATE OF color ON public.tshirt_variants
  FOR EACH ROW
  EXECUTE FUNCTION public.tshirt_variants_normalize_color();

-- Con color siempre canónico gracias al trigger de arriba, este índice
-- único por columnas exactas ahora sí impide de raíz que el mismo producto
-- tenga dos filas del mismo color(normalizado)+talla, y en la práctica
-- impide que un color quede "partido" en dos cadenas distintas — nunca
-- podrán coexistir dos cadenas distintas para el mismo color en el mismo
-- producto. Se corrigen los datos (arriba) antes de crear este índice para
-- que su creación no falle contra una violación preexistente — confirmado
-- por auditoría de los datos reales que ninguna de las filas afectadas
-- comparte la misma talla dentro del mismo color, así el UPDATE de arriba
-- no puede generar un conflicto acá.
CREATE UNIQUE INDEX IF NOT EXISTS tshirt_variants_tshirt_id_color_size_key
  ON public.tshirt_variants (tshirt_id, color, size);

COMMIT;
