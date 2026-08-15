-- ============================================================
-- Migration: talla XS — variantes para las camisetas existentes
-- ============================================================
-- Contexto:
--   Se agrega XS como talla válida en todo el sistema (lib/constants/
--   size_order.ts: SIZE_ORDER ahora empieza en 'XS'; types/database.ts:
--   Size ahora incluye 'XS'). Toda camiseta creada DE AHORA EN ADELANTE ya
--   recibe XS automáticamente: tanto createTshirtAction (CRUD individual)
--   como el flujo de Carga Masiva generan sus variantes por defecto
--   iterando KNOWN_COLORS × SIZE_ORDER (ver
--   lib/utils/tshirt_variant_groups.ts / lib/actions/admin_tshirts_actions.ts),
--   así que ya recorren SIZE_ORDER con XS incluida sin cambio de código.
--
--   Esta migración cubre el hueco que ese cambio de código NO cubre: las
--   camisetas que YA EXISTÍAN en la base antes de este cambio, cuyas
--   variantes ya fueron generadas (sin XS) por create_checkout_order/
--   createTshirtAction en su momento. Tras
--   20260822000000_test_data_cleanup.sql quedan exactamente 5 camisetas en
--   `tshirt` — no se hardcodean sus ids: se leen dinámicamente desde
--   `tshirt_variants`, así que esta migración es correcta sin importar
--   cuántas/cuáles camisetas existan en el momento de aplicarla (si en
--   algún entorno hubiera más de 5, igual sería correcta: solo agrega XS
--   donde falte, para cada color que cada camiseta ya tenga).
--
--   Modelo de datos verificado antes de escribir esto (ver comentario en
--   lib/infrastructure/datasources/tshirts_datasource_impl.ts,
--   FULL_SELECT_COLUMNS): tshirt_variants es una tabla con drift (nunca
--   creada por una migración versionada, igual que orders/payment en su
--   momento) con exactamente las columnas (id, tshirt_id, color, size,
--   available) — sin stock, sin precio propio, sin sku. No se recrea la
--   tabla; solo se insertan filas siguiendo ese mismo modelo.
--
-- Alcance:
--   1. Por cada combinación (tshirt_id, color) que ya tenga al menos una
--      variante hoy, se inserta la fila XS correspondiente si no existe
--      todavía — available = TRUE, mismo valor por defecto que usa
--      createTshirtAction al generar variantes nuevas. Idempotente: si se
--      corre dos veces, la segunda vez no inserta nada (NOT EXISTS).
--   2. Si `tshirt_variants.size` tuviera un CHECK de valores válidos
--      (drift, nunca versionado — no se pudo confirmar con certeza sin
--      acceso a la base real, mismo caso que orders_status_check antes de
--      20260823000000_order_status_flow_and_tracking.sql), se busca
--      dinámicamente por columna (no por nombre) y se reemplaza por uno
--      que incluya 'XS' junto con los valores ya existentes. Si no existe
--      tal CHECK, este bloque no hace nada.
--
-- No incluido a propósito:
--   - No se tocan camisetas eliminadas ni se reintroduce ningún dato de
--     20260822000000_test_data_cleanup.sql.
--   - No se inventa un límite de stock por variante (no existe hoy).
-- ============================================================

BEGIN;

-- ------------------------------------------------------------
-- 1. CHECK de tshirt_variants.size, si existiera (defensivo)
-- ------------------------------------------------------------
DO $$
DECLARE
  r RECORD;
  size_attnum SMALLINT;
BEGIN
  SELECT attnum INTO size_attnum
  FROM pg_attribute
  WHERE attrelid = 'public.tshirt_variants'::regclass AND attname = 'size' AND NOT attisdropped;

  FOR r IN
    SELECT con.conname, pg_get_constraintdef(con.oid) AS def
    FROM pg_constraint con
    WHERE con.conrelid = 'public.tshirt_variants'::regclass
      AND con.contype = 'c'
      AND size_attnum = ANY (con.conkey)
  LOOP
    -- Ya incluye 'XS' (ej. si esta migración se reintenta) -> no hacer nada.
    IF r.def NOT ILIKE '%XS%' THEN
      EXECUTE format('ALTER TABLE public.tshirt_variants DROP CONSTRAINT %I', r.conname);
      EXECUTE format(
        'ALTER TABLE public.tshirt_variants ADD CONSTRAINT %I CHECK (size IN (''XS'',''S'',''M'',''L'',''XL'',''XXL''))',
        r.conname
      );
    END IF;
  END LOOP;
END $$;

-- ------------------------------------------------------------
-- 2. Variantes XS para cada (tshirt_id, color) ya existente
-- ------------------------------------------------------------
INSERT INTO public.tshirt_variants (tshirt_id, color, size, available)
SELECT DISTINCT tv.tshirt_id, tv.color, 'XS', TRUE
FROM public.tshirt_variants tv
WHERE NOT EXISTS (
  SELECT 1
  FROM public.tshirt_variants existing
  WHERE existing.tshirt_id = tv.tshirt_id
    AND existing.color = tv.color
    AND existing.size = 'XS'
);

COMMIT;
