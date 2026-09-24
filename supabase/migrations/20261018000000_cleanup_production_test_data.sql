-- ============================================================
-- Migration: limpieza de datos de prueba antes del lanzamiento
-- ============================================================
-- Contexto:
--   Antes del lanzamiento de Madcarmo se eliminan:
--     1. TODOS los pedidos (orders) y lo que cuelga estrictamente de ellos.
--     2. La camiseta de prueba con referencia EXACTA 'MDC-0146'.
--     3. La gorra de prueba con referencia EXACTA 'MDCG-0011'.
--   Solo datos (DML). NO modifica esquema, funciones, triggers, RLS ni
--   policies. No desactiva FKs ni triggers.
--
-- Auditoría previa (solo lectura, esquema real vía PostgREST + migraciones):
--
--   FKs hacia public.orders:
--     order_items.order_id            NOT NULL  -> se borra (hijo del pedido)
--     payment.order_id                NOT NULL  -> se borra (hijo 1:1 del pedido)
--     order_status_history.order_id   NOT NULL  -> se borra (historial del pedido)
--     payment_attempts.order_id       NULLABLE, sin ON DELETE (NO ACTION)
--         -> NO se borra: se desvincula (order_id = NULL). Es el registro de
--            auditoría del cobro Wompi (wompi_transaction_id, wompi_payload,
--            checkout_payload). Ver nota "payment_attempts" abajo.
--     inventory_movements.order_id    ON DELETE SET NULL -> se conserva el
--            movimiento (kardex inmutable); solo pierde el vínculo al pedido.
--     discount_code_redemptions.order_id  NOT NULL, NO ACTION -> NO se borra
--            en silencio: si existe alguna fila, la migración ABORTA.
--     returns.order_id                ON DELETE RESTRICT -> registro legal
--            (retracto/garantía): si existe alguna fila, la migración ABORTA.
--     (pqrsf.order_id ya no existe — 20261010000001.)
--
--   Dependencias de public.tshirt / tshirt_variants (MDC-0146):
--     tshirt_variants, image, tshirt_genders, tshirt_categories, tshirt_tags,
--     favorites.tshirt_id, promotion_products.tshirt_id (solo la fila de
--     vínculo; la promoción se conserva), tshirt_variant_stock (por variante),
--     combo_tshirt_items (ON DELETE RESTRICT -> si existe, ABORTA; nunca se
--     rompe un Combo), order_items.tshirt_variant_id (NO ACTION; queda en 0
--     al borrar los pedidos primero).
--     Referencias blandas (sin FK): cart_items.product_id/variant_id -> se
--     borran; mailerlite_ecommerce_products.product_id (caché de sync) -> se
--     borra; inventory_movements.variant_id y stock_reservation_items.
--     variant_id -> se CONSERVAN (auditoría; ver notas).
--
--   Dependencias de public.cap / cap_variants (MDCG-0011):
--     cap_variants, cap_images, cap_categories, cap_tags, favorites.cap_id,
--     promotion_products.cap_id, cap_variant_stock, combo_cap_items
--     (RESTRICT -> ABORTA si existe), order_items.cap_variant_id (NO ACTION).
--     Mismas referencias blandas que la camiseta.
--
-- Notas de diseño:
--   * payment_attempts: se desvinculan los intentos 'approved' de sus
--     pedidos (order_id = NULL) en vez de borrarlos. Efectos verificados:
--       - admin_list_customers / list_abandoned_cart_attempts_for_mailerlite
--         excluyen status IN ('approved','stock_conflict'), así que un
--         intento aprobado sin order_id NO pasa a verse como "carrito
--         abandonado".
--       - finalize_wompi_payment_attempt: si Wompi reenviara un evento
--         APPROVED de esas transacciones, la guarda de idempotencia ya no
--         corta (order_id NULL), pero la reserva está 'consumed' (no
--         'active'), así que el intento pasa a 'stock_conflict' y NUNCA se
--         crea un pedido nuevo.
--       - El trigger BEFORE UPDATE set_payment_attempts_updated_at actualiza
--         updated_at de esas filas (inocuo).
--   * stock_reservations / stock_reservation_items: cuelgan de
--     payment_attempts (no de orders) y se conservan. Se aborta si alguna
--     reserva ACTIVA contiene variantes de los productos a borrar (habría un
--     checkout en curso). Las reservas terminales (expired/consumed/
--     released) conservan su variant_id como referencia blanda, igual que
--     ya ocurre hoy al eliminar un producto desde Admin.
--   * inventory_movements: kardex inmutable (20261002000000 guarda snapshot
--     de color/talla justamente para sobrevivir al borrado de la variante).
--     Se conserva completo.
--   * Supabase Storage: se borran las filas de `image` / `cap_images`, NO
--     los archivos del bucket `images` (tshirts/<id>/, caps/<id>/). Quedan
--     huérfanos e inocuos; borrarlos es un paso aparte (Dashboard/API).
--   * Datos externos (GA4 purchase ya enviado, órdenes/productos ya
--     sincronizados en MailerLite) no se pueden deshacer desde SQL.
--   * Las secuencias de referencia NO se reinician: el próximo pedido
--     seguirá la numeración (ORD-000109, ...), igual que MDC/MDCG.
-- ============================================================

BEGIN;

-- ============================================================
-- 0. OBJETIVOS Y GUARDAS (abortan antes de modificar nada)
-- ============================================================
CREATE TEMP TABLE cleanup_target_tshirt ON COMMIT DROP AS
SELECT id FROM public.tshirt WHERE reference = 'MDC-0146';

CREATE TEMP TABLE cleanup_target_cap ON COMMIT DROP AS
SELECT id FROM public.cap WHERE reference = 'MDCG-0011';

CREATE TEMP TABLE cleanup_target_tshirt_variants ON COMMIT DROP AS
SELECT id FROM public.tshirt_variants
WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);

CREATE TEMP TABLE cleanup_target_cap_variants ON COMMIT DROP AS
SELECT id FROM public.cap_variants
WHERE cap_id IN (SELECT id FROM cleanup_target_cap);

-- Conteos "antes" para validar al final que no se tocó nada fuera del
-- alcance.
CREATE TEMP TABLE cleanup_before ON COMMIT DROP AS
SELECT
  (SELECT COUNT(*) FROM public.tshirt)                                   AS tshirts,
  (SELECT COUNT(*) FROM public.cap)                                      AS caps,
  (SELECT COUNT(*) FROM public.combo)                                    AS combos,
  (SELECT COUNT(*) FROM public.tshirt_variants
     WHERE tshirt_id NOT IN (SELECT id FROM cleanup_target_tshirt))      AS other_tshirt_variants,
  (SELECT COUNT(*) FROM public.cap_variants
     WHERE cap_id NOT IN (SELECT id FROM cleanup_target_cap))            AS other_cap_variants,
  (SELECT COUNT(*) FROM public.profiles)                                 AS profiles,
  (SELECT COUNT(*) FROM auth.users)                                      AS auth_users,
  (SELECT COUNT(*) FROM public.payment_attempts)                         AS payment_attempts,
  (SELECT COUNT(*) FROM public.stock_reservations)                       AS stock_reservations,
  (SELECT COUNT(*) FROM public.stock_reservation_items)                  AS stock_reservation_items,
  (SELECT COUNT(*) FROM public.inventory_movements)                      AS inventory_movements,
  (SELECT COUNT(*) FROM public.promotions)                               AS promotions,
  (SELECT COUNT(*) FROM public.categories)                               AS categories,
  (SELECT COUNT(*) FROM public.carts)                                    AS carts,
  (SELECT COUNT(*) FROM public.checkout_recovery_tokens)                 AS checkout_recovery_tokens,
  (SELECT COUNT(*) FROM public.mailerlite_abandoned_cart_events)         AS ml_cart_events,
  (SELECT COUNT(*) FROM public.mailerlite_abandoned_cart_sends)          AS ml_cart_sends,
  (SELECT COUNT(*) FROM public.satisfaction_surveys)                     AS satisfaction_surveys;

DO $$
DECLARE
  v_count INT;
BEGIN
  -- Los dos productos deben existir exactamente una vez (reference es UNIQUE,
  -- pero si ya no existen algo cambió y merece revisión manual).
  SELECT COUNT(*) INTO v_count FROM cleanup_target_tshirt;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Migración abortada: se esperaba 1 camiseta MDC-0146, se encontraron %', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM cleanup_target_cap;
  IF v_count <> 1 THEN
    RAISE EXCEPTION 'Migración abortada: se esperaba 1 gorra MDCG-0011, se encontraron %', v_count;
  END IF;

  -- Nunca romper un Combo (combo_*_items son ON DELETE RESTRICT).
  SELECT COUNT(*) INTO v_count FROM public.combo_tshirt_items
  WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Migración abortada: MDC-0146 pertenece a % fila(s) de combo_tshirt_items', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.combo_cap_items
  WHERE cap_id IN (SELECT id FROM cleanup_target_cap);
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Migración abortada: MDCG-0011 pertenece a % fila(s) de combo_cap_items', v_count;
  END IF;

  -- Ningún checkout en curso puede tener stock reservado de estos productos.
  SELECT COUNT(*) INTO v_count
  FROM public.stock_reservation_items sri
  JOIN public.stock_reservations sr ON sr.id = sri.reservation_id
  WHERE sr.status = 'active'
    AND (
      (sri.product_type = 'tshirt' AND sri.variant_id IN (SELECT id FROM cleanup_target_tshirt_variants))
      OR (sri.product_type = 'cap' AND sri.variant_id IN (SELECT id FROM cleanup_target_cap_variants))
    );
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Migración abortada: % línea(s) de reserva ACTIVA sobre variantes de MDC-0146/MDCG-0011', v_count;
  END IF;

  -- Devoluciones: registro legal (retracto/garantía) y FK RESTRICT hacia
  -- orders. No se borran automáticamente.
  SELECT COUNT(*) INTO v_count FROM public.returns;
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Migración abortada: existen % devolución(es) ligadas a pedidos — requieren decisión manual', v_count;
  END IF;

  -- Redenciones de cupón: order_id NOT NULL / NO ACTION. Borrarlas
  -- "liberaría" usos de cupón; no se hace sin decisión explícita.
  SELECT COUNT(*) INTO v_count FROM public.discount_code_redemptions;
  IF v_count > 0 THEN
    RAISE EXCEPTION 'Migración abortada: existen % redención(es) de cupón ligadas a pedidos — requieren decisión manual', v_count;
  END IF;

  SELECT COUNT(*) INTO v_count FROM public.orders;
  RAISE NOTICE 'Pedidos a eliminar: %', v_count;
END $$;


-- ============================================================
-- 1. PEDIDOS (todos)
-- ============================================================
-- Desvincular (NO borrar) la auditoría de pagos Wompi e inventario.
UPDATE public.payment_attempts
SET order_id = NULL
WHERE order_id IS NOT NULL;

-- Equivale al ON DELETE SET NULL de la FK; explícito para no depender de él.
UPDATE public.inventory_movements
SET order_id = NULL
WHERE order_id IS NOT NULL;

-- Hijos estrictos del pedido (order_id NOT NULL): no pueden existir sin él.
DELETE FROM public.order_status_history;
DELETE FROM public.payment;
DELETE FROM public.order_items;
DELETE FROM public.orders;


-- ============================================================
-- 2. CAMISETA MDC-0146
-- ============================================================
DELETE FROM public.cart_items
WHERE product_type = 'tshirt'
  AND (product_id IN (SELECT id FROM cleanup_target_tshirt)
       OR variant_id IN (SELECT id FROM cleanup_target_tshirt_variants));

DELETE FROM public.favorites
WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);

-- Solo la fila de vínculo; la promoción (y sus demás objetivos) se conserva.
DELETE FROM public.promotion_products
WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);

DELETE FROM public.mailerlite_ecommerce_products
WHERE product_type = 'tshirt'
  AND product_id IN (SELECT id FROM cleanup_target_tshirt);

DELETE FROM public.tshirt_variant_stock
WHERE variant_id IN (SELECT id FROM cleanup_target_tshirt_variants);

DELETE FROM public.tshirt_variants
WHERE id IN (SELECT id FROM cleanup_target_tshirt_variants);

DELETE FROM public.image
WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);

DELETE FROM public.tshirt_genders
WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);

DELETE FROM public.tshirt_categories
WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);

DELETE FROM public.tshirt_tags
WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);

DELETE FROM public.tshirt
WHERE id IN (SELECT id FROM cleanup_target_tshirt);


-- ============================================================
-- 3. GORRA MDCG-0011
-- ============================================================
DELETE FROM public.cart_items
WHERE product_type = 'cap'
  AND (product_id IN (SELECT id FROM cleanup_target_cap)
       OR variant_id IN (SELECT id FROM cleanup_target_cap_variants));

DELETE FROM public.favorites
WHERE cap_id IN (SELECT id FROM cleanup_target_cap);

DELETE FROM public.promotion_products
WHERE cap_id IN (SELECT id FROM cleanup_target_cap);

DELETE FROM public.mailerlite_ecommerce_products
WHERE product_type = 'cap'
  AND product_id IN (SELECT id FROM cleanup_target_cap);

DELETE FROM public.cap_variant_stock
WHERE variant_id IN (SELECT id FROM cleanup_target_cap_variants);

DELETE FROM public.cap_variants
WHERE id IN (SELECT id FROM cleanup_target_cap_variants);

DELETE FROM public.cap_images
WHERE cap_id IN (SELECT id FROM cleanup_target_cap);

DELETE FROM public.cap_categories
WHERE cap_id IN (SELECT id FROM cleanup_target_cap);

DELETE FROM public.cap_tags
WHERE cap_id IN (SELECT id FROM cleanup_target_cap);

DELETE FROM public.cap
WHERE id IN (SELECT id FROM cleanup_target_cap);


-- ============================================================
-- 4. VALIDACIÓN FINAL — cualquier fallo revierte TODA la migración
-- ============================================================
DO $$
DECLARE
  b  RECORD;
  v  BIGINT;
BEGIN
  SELECT * INTO b FROM cleanup_before;

  -- Pedidos
  SELECT COUNT(*) INTO v FROM public.orders;
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: orders = % (esperado 0)', v; END IF;
  SELECT COUNT(*) INTO v FROM public.order_items;
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: order_items = % (esperado 0)', v; END IF;
  SELECT COUNT(*) INTO v FROM public.payment;
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: payment = % (esperado 0)', v; END IF;
  SELECT COUNT(*) INTO v FROM public.order_status_history;
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: order_status_history = % (esperado 0)', v; END IF;
  SELECT COUNT(*) INTO v FROM public.payment_attempts WHERE order_id IS NOT NULL;
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: payment_attempts con order_id = % (esperado 0)', v; END IF;
  SELECT COUNT(*) INTO v FROM public.inventory_movements WHERE order_id IS NOT NULL;
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: inventory_movements con order_id = % (esperado 0)', v; END IF;

  -- Productos objetivo
  SELECT COUNT(*) INTO v FROM public.tshirt WHERE reference = 'MDC-0146';
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: MDC-0146 = % (esperado 0)', v; END IF;
  SELECT COUNT(*) INTO v FROM public.cap WHERE reference = 'MDCG-0011';
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: MDCG-0011 = % (esperado 0)', v; END IF;

  -- Ningún otro producto tocado
  SELECT COUNT(*) INTO v FROM public.tshirt;
  IF v <> b.tshirts - 1 THEN RAISE EXCEPTION 'Validación: tshirt = % (esperado %)', v, b.tshirts - 1; END IF;
  SELECT COUNT(*) INTO v FROM public.cap;
  IF v <> b.caps - 1 THEN RAISE EXCEPTION 'Validación: cap = % (esperado %)', v, b.caps - 1; END IF;
  SELECT COUNT(*) INTO v FROM public.combo;
  IF v <> b.combos THEN RAISE EXCEPTION 'Validación: combo = % (esperado %)', v, b.combos; END IF;
  SELECT COUNT(*) INTO v FROM public.tshirt_variants;
  IF v <> b.other_tshirt_variants THEN RAISE EXCEPTION 'Validación: tshirt_variants = % (esperado %)', v, b.other_tshirt_variants; END IF;
  SELECT COUNT(*) INTO v FROM public.cap_variants;
  IF v <> b.other_cap_variants THEN RAISE EXCEPTION 'Validación: cap_variants = % (esperado %)', v, b.other_cap_variants; END IF;

  -- Nada eliminado fuera del alcance (usuarios, auditoría, configuración)
  SELECT COUNT(*) INTO v FROM public.profiles;
  IF v <> b.profiles THEN RAISE EXCEPTION 'Validación: profiles cambió (% -> %)', b.profiles, v; END IF;
  SELECT COUNT(*) INTO v FROM auth.users;
  IF v <> b.auth_users THEN RAISE EXCEPTION 'Validación: auth.users cambió (% -> %)', b.auth_users, v; END IF;
  SELECT COUNT(*) INTO v FROM public.payment_attempts;
  IF v <> b.payment_attempts THEN RAISE EXCEPTION 'Validación: payment_attempts cambió (% -> %)', b.payment_attempts, v; END IF;
  SELECT COUNT(*) INTO v FROM public.stock_reservations;
  IF v <> b.stock_reservations THEN RAISE EXCEPTION 'Validación: stock_reservations cambió (% -> %)', b.stock_reservations, v; END IF;
  SELECT COUNT(*) INTO v FROM public.stock_reservation_items;
  IF v <> b.stock_reservation_items THEN RAISE EXCEPTION 'Validación: stock_reservation_items cambió (% -> %)', b.stock_reservation_items, v; END IF;
  SELECT COUNT(*) INTO v FROM public.inventory_movements;
  IF v <> b.inventory_movements THEN RAISE EXCEPTION 'Validación: inventory_movements cambió (% -> %)', b.inventory_movements, v; END IF;
  SELECT COUNT(*) INTO v FROM public.promotions;
  IF v <> b.promotions THEN RAISE EXCEPTION 'Validación: promotions cambió (% -> %)', b.promotions, v; END IF;
  SELECT COUNT(*) INTO v FROM public.categories;
  IF v <> b.categories THEN RAISE EXCEPTION 'Validación: categories cambió (% -> %)', b.categories, v; END IF;
  SELECT COUNT(*) INTO v FROM public.carts;
  IF v <> b.carts THEN RAISE EXCEPTION 'Validación: carts cambió (% -> %)', b.carts, v; END IF;
  SELECT COUNT(*) INTO v FROM public.checkout_recovery_tokens;
  IF v <> b.checkout_recovery_tokens THEN RAISE EXCEPTION 'Validación: checkout_recovery_tokens cambió (% -> %)', b.checkout_recovery_tokens, v; END IF;
  SELECT COUNT(*) INTO v FROM public.mailerlite_abandoned_cart_events;
  IF v <> b.ml_cart_events THEN RAISE EXCEPTION 'Validación: mailerlite_abandoned_cart_events cambió (% -> %)', b.ml_cart_events, v; END IF;
  SELECT COUNT(*) INTO v FROM public.mailerlite_abandoned_cart_sends;
  IF v <> b.ml_cart_sends THEN RAISE EXCEPTION 'Validación: mailerlite_abandoned_cart_sends cambió (% -> %)', b.ml_cart_sends, v; END IF;
  SELECT COUNT(*) INTO v FROM public.satisfaction_surveys;
  IF v <> b.satisfaction_surveys THEN RAISE EXCEPTION 'Validación: satisfaction_surveys cambió (% -> %)', b.satisfaction_surveys, v; END IF;

  -- Sin referencias colgando hacia los productos eliminados
  SELECT COUNT(*) INTO v FROM public.cart_items
  WHERE (product_type = 'tshirt' AND (product_id IN (SELECT id FROM cleanup_target_tshirt)
                                      OR variant_id IN (SELECT id FROM cleanup_target_tshirt_variants)))
     OR (product_type = 'cap'    AND (product_id IN (SELECT id FROM cleanup_target_cap)
                                      OR variant_id IN (SELECT id FROM cleanup_target_cap_variants)));
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % cart_items apuntan a MDC-0146/MDCG-0011', v; END IF;

  SELECT COUNT(*) INTO v FROM public.favorites
  WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt)
     OR cap_id IN (SELECT id FROM cleanup_target_cap);
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % favorites apuntan a MDC-0146/MDCG-0011', v; END IF;

  SELECT COUNT(*) INTO v FROM public.image
  WHERE tshirt_id IN (SELECT id FROM cleanup_target_tshirt);
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % image de MDC-0146', v; END IF;
  SELECT COUNT(*) INTO v FROM public.cap_images
  WHERE cap_id IN (SELECT id FROM cleanup_target_cap);
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % cap_images de MDCG-0011', v; END IF;

  -- Promociones: ningún vínculo hacia productos inexistentes
  SELECT COUNT(*) INTO v FROM public.promotion_products pp
  WHERE (pp.tshirt_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.tshirt t WHERE t.id = pp.tshirt_id))
     OR (pp.cap_id    IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.cap c    WHERE c.id = pp.cap_id))
     OR (pp.combo_id  IS NOT NULL AND NOT EXISTS (SELECT 1 FROM public.combo k  WHERE k.id = pp.combo_id));
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % promotion_products apuntan a productos inexistentes', v; END IF;

  -- Stock / reservas: sin huérfanos
  SELECT COUNT(*) INTO v FROM public.tshirt_variant_stock s
  WHERE NOT EXISTS (SELECT 1 FROM public.tshirt_variants tv WHERE tv.id = s.variant_id);
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % tshirt_variant_stock huérfanos', v; END IF;
  SELECT COUNT(*) INTO v FROM public.cap_variant_stock s
  WHERE NOT EXISTS (SELECT 1 FROM public.cap_variants cv WHERE cv.id = s.variant_id);
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % cap_variant_stock huérfanos', v; END IF;
  SELECT COUNT(*) INTO v FROM public.stock_reservations sr
  WHERE NOT EXISTS (SELECT 1 FROM public.payment_attempts pa WHERE pa.id = sr.payment_attempt_id);
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % stock_reservations sin payment_attempt', v; END IF;
  SELECT COUNT(*) INTO v FROM public.stock_reservation_items sri
  WHERE NOT EXISTS (SELECT 1 FROM public.stock_reservations sr WHERE sr.id = sri.reservation_id);
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % stock_reservation_items sin reserva', v; END IF;
  -- Una reserva ACTIVA sobre una variante inexistente sí sería un huérfano
  -- real (retendría stock fantasma). Las terminales conservan su variant_id
  -- como referencia histórica blanda.
  SELECT COUNT(*) INTO v
  FROM public.stock_reservation_items sri
  JOIN public.stock_reservations sr ON sr.id = sri.reservation_id
  WHERE sr.status = 'active'
    AND (
      (sri.product_type = 'tshirt' AND NOT EXISTS (SELECT 1 FROM public.tshirt_variants tv WHERE tv.id = sri.variant_id))
      OR (sri.product_type = 'cap' AND NOT EXISTS (SELECT 1 FROM public.cap_variants cv WHERE cv.id = sri.variant_id))
    );
  IF v <> 0 THEN RAISE EXCEPTION 'Validación: % líneas de reserva ACTIVA sobre variantes inexistentes', v; END IF;

  RAISE NOTICE 'Limpieza OK: orders=0, MDC-0146=0, MDCG-0011=0; tshirt % -> %, cap % -> %',
    b.tshirts, b.tshirts - 1, b.caps, b.caps - 1;
END $$;

COMMIT;
