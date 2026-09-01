-- ============================================================
-- Migration: promociones — objetivo directo a Gorra + banderas "todas"
-- ============================================================
-- Contexto:
--   El panel de Promociones reemplaza "Aplicar a Producto" (una camiseta
--   suelta) por dos opciones explícitas: "Aplicar a Camiseta" y "Aplicar a
--   Gorra", ambas por referencia (MDC-/MDCG-), multi-selección y con una
--   opción "Aplicar a todas las camisetas / gorras".
--
--   `promotion_products` ya es un objetivo polimórfico: exactamente UNO de
--   tshirt_id / category_id / tag_id / gender_id / combo_id por fila (ver
--   20260830010000_combo_promotion_targets.sql). "Aplicar a Camiseta" sigue
--   usando tshirt_id tal cual — no hace falta columna nueva. "Aplicar a
--   Gorra" necesita una: se agrega cap_id con el mismo criterio exacto que
--   combo_id (nullable, FK ON DELETE CASCADE, dentro del CHECK de "un solo
--   objetivo", índice único parcial por (promotion_id, cap_id)).
--
--   "Aplicar a todas las camisetas / gorras" NO es una fila de
--   promotion_products (no hay un id de producto que apuntar): son dos
--   banderas booleanas en `promotions`. Cuando una está activa, la capa de
--   aplicación vacía la selección manual de ese tipo para esa promoción —
--   nunca coexisten una bandera "todas" y filas tshirt_id/cap_id del mismo
--   tipo (ver promotions_service.ts).
--
-- Alcance:
--   1. promotion_products.cap_id (UUID NULL, FK cap ON DELETE CASCADE).
--   2. CHECK "un solo objetivo" pasa de 5 a 6 columnas.
--   3. Índice único parcial (promotion_id, cap_id).
--   4. promotions.applies_to_all_tshirts / applies_to_all_caps
--      (BOOLEAN NOT NULL DEFAULT FALSE) — las promociones existentes quedan
--      en false, sin cambio de comportamiento.
--
-- ------------------------------------------------------------
-- Nota de ejecución (deadlock 40P01 en el primer intento):
--   `promotions` y `promotion_products` son tablas MUY leídas en caliente
--   (getActivePromotionsForProducts, getTshirtIdsOnSale, y sobre todo la
--   función de checkout prepare_wompi_payment, que las lee con un JOIN
--   dentro de una única transacción larga). La versión anterior de esta
--   migración alteraba primero `promotion_products` y luego `promotions`;
--   una transacción concurrente que ya tenía tomada `promotions` y pedía
--   `promotion_products` cerró el ciclo de deadlock.
--
--   El SQL en sí es correcto — no hay bug de esquema. Para hacerlo robusto
--   bajo carga:
--     * SET LOCAL lock_timeout: si no consigue los locks rápido, aborta
--       LIMPIO (rollback total de la transacción, nada aplicado a medias) y
--       se puede reintentar; nunca queda colgado ni a mitad.
--     * LOCK TABLE ... IN ACCESS EXCLUSIVE MODE al principio: adquiere de
--       una sola vez, en un orden fijo (padre `promotions` antes que hija
--       `promotion_products`, mismo sentido que la FK y que el plan de
--       lectura habitual), TODOS los locks fuertes que la migración
--       necesita — así ningún ALTER posterior vuelve a pedir un lock nuevo
--       sobre estas dos tablas a mitad de camino.
--     * `cap` NO se bloquea: la creación de la FK sólo toma un
--       SHARE ROW EXCLUSIVE breve sobre `cap` (no bloquea SELECTs, sólo
--       escrituras/DDL de `cap`). Aun así conviene correr esta migración
--       cuando nadie esté editando gorras en el Admin.
--   Recomendación operativa: ejecutar en una ventana de bajo tráfico,
--   idealmente con el checkout pausado. Si aun así aborta por lock/deadlock,
--   la transacción revierte por completo — volver a ejecutar tal cual.
--
--   Operaciones marcadas IF [NOT] EXISTS / guardadas por pg_constraint para
--   que sea seguro re-ejecutar si un intento anterior aplicó parte (aunque
--   con BEGIN/COMMIT un fallo revierte todo, no debería quedar estado
--   parcial).
--
-- No incluido a propósito:
--   - No se toca la resolución de descuentos del storefront/checkout
--     (getTshirtIdsOnSale / getActivePromotionsForProducts / prepare_wompi_payment):
--     esta migración solo abre el modelo de datos. La aplicación real del
--     descuento a gorras y a "todas" es un paso posterior.
-- ============================================================

BEGIN;

-- Falla limpio (rollback total, reintentable) en vez de colgarse o
-- deadlockear a mitad si las tablas están muy contendidas.
SET LOCAL lock_timeout = '5s';

-- Adquiere de una sola vez, en orden fijo (padre -> hija), los locks
-- exclusivos sobre las dos tablas calientes. Después de esto ningún ALTER
-- vuelve a pedir un lock nuevo sobre ellas.
LOCK TABLE public.promotions, public.promotion_products IN ACCESS EXCLUSIVE MODE;

-- ---- 1. promotions: banderas "todas" (metadata + default constante, rápido) ----
ALTER TABLE public.promotions
  ADD COLUMN IF NOT EXISTS applies_to_all_tshirts BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS applies_to_all_caps    BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.promotions.applies_to_all_tshirts IS 'Si es true, la promoción aplica a TODAS las camisetas. Excluyente con las filas promotion_products.tshirt_id de esta misma promoción (la capa de aplicación vacía la selección manual al activar la bandera).';
COMMENT ON COLUMN public.promotions.applies_to_all_caps IS 'Igual que applies_to_all_tshirts pero para Gorras (excluyente con promotion_products.cap_id de esta promoción).';

-- ---- 2. promotion_products.cap_id ----
-- Columna sin FK primero: sólo toca `promotion_products` (ya bloqueada).
ALTER TABLE public.promotion_products
  ADD COLUMN IF NOT EXISTS cap_id UUID;

-- FK en un paso aparte y guardada (idempotente). Sólo aquí se toma un lock
-- breve sobre `cap` (SHARE ROW EXCLUSIVE, no bloquea lecturas). La columna
-- es 100% NULL recién creada, así que la validación es instantánea.
DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'promotion_products_cap_id_fkey'
      AND conrelid = 'public.promotion_products'::regclass
  ) THEN
    ALTER TABLE public.promotion_products
      ADD CONSTRAINT promotion_products_cap_id_fkey
      FOREIGN KEY (cap_id) REFERENCES public.cap(id) ON DELETE CASCADE;
  END IF;
END $$;

COMMENT ON COLUMN public.promotion_products.cap_id IS 'Objetivo cuando la promoción se aplica directamente a una Gorra puntual (mismo criterio que tshirt_id/combo_id). Mutuamente excluyente con el resto. Sin herencia por colección/etiqueta/género.';

-- ---- 3. CHECK "un solo objetivo": de 5 a 6 columnas ----
-- Drop-then-add con el MISMO nombre, mismo patrón que
-- 20260830010000_combo_promotion_targets.sql cuando sumó combo_id. El DROP
-- IF EXISTS deja la operación segura de re-ejecutar.
ALTER TABLE public.promotion_products
  DROP CONSTRAINT IF EXISTS promotion_products_one_target;

ALTER TABLE public.promotion_products
  ADD CONSTRAINT promotion_products_one_target CHECK (
    (CASE WHEN tshirt_id   IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN category_id IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN tag_id      IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN gender_id   IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN combo_id    IS NOT NULL THEN 1 ELSE 0 END)
    + (CASE WHEN cap_id      IS NOT NULL THEN 1 ELSE 0 END)
    = 1
  );

-- ---- 4. Índice único parcial (promotion_id, cap_id) ----
CREATE UNIQUE INDEX IF NOT EXISTS promotion_products_promotion_cap_key
  ON public.promotion_products (promotion_id, cap_id)
  WHERE cap_id IS NOT NULL;

COMMIT;
