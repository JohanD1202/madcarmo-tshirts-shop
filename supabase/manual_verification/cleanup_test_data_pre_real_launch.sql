-- ============================================================================
-- LIMPIEZA DE DATOS DE PRUEBA — PRE-LANZAMIENTO CON DATOS REALES
-- ============================================================================
-- NO es una migración. Script de una sola ejecución, manual, revisable.
-- Ejecutar COMPLETO en Supabase → SQL Editor (rol `postgres`), tal cual,
-- dentro de su transacción BEGIN/COMMIT. Si CUALQUIER DELETE choca con una
-- FK no prevista, TODA la transacción hace ROLLBACK y no se pierde nada —
-- en ese caso, copiar el error y revisar antes de reintentar.
--
-- ORIGEN DEL ORDEN DE BORRADO: reconstruido desde supabase/migrations/*.sql
-- (este proyecto es migration-driven) + el precedente ya validado
-- 20260822000000_test_data_cleanup.sql. Las tablas drift (orders,
-- order_items, payment, tshirt, tshirt_variants, image, profiles) no tienen
-- CREATE TABLE versionado; su borrado se hace SIEMPRE hijos-antes-que-padre,
-- sin depender de si su FK tiene ON DELETE CASCADE.
--
-- QUÉ CONSERVA (intacto):
--   * Los 2 administradores: idarragajohan8@gmail.com y madcarmo.col@gmail.com
--     (auth.users + profiles + rol + metadata + credenciales). Además, por
--     seguridad, CUALQUIER otro usuario con profiles.role = 'admin' tampoco
--     se borra (se reporta al final para que decidas).
--   * newsletter_settings, shipping_settings, shipping_free_cities,
--     stock_reservation_settings, discount_codes (MADCARMO10), coupons,
--     genders — configuración / datos de referencia.
--   * Toda la estructura: tablas, funciones, RPCs, triggers, RLS,
--     constraints, índices, migraciones, Wompi, envíos.
--
-- QUÉ BORRA: productos (camisetas, gorras, combos) y TODO lo dependiente,
--   stock y movimientos, pedidos y pagos, payment_attempts y reservas,
--   devoluciones, PQRSF, colecciones (categories), etiquetas (tags),
--   promociones, carritos, y todos los clientes/suscriptores de prueba
--   salvo los 2 admins.
--
-- ⚠️ ACCIONES MANUALES APARTE (no las hace este SQL — ver notas al final):
--   1. Archivos huérfanos en Supabase Storage (buckets `images` y
--      `return-evidence`).
--   2. Verificar que borrar de auth.users funcione con tu rol (en el SQL
--      Editor de Supabase corre como `postgres` y sí puede; si no, usar el
--      panel Auth o la Admin API).
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 0. GUARDA: los 2 admins objetivo deben existir y ser admin. Si no, ABORTA.
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_target_admins INT;
BEGIN
  SELECT COUNT(*) INTO v_target_admins
  FROM public.profiles p
  JOIN auth.users u ON u.id = p.id
  WHERE lower(u.email) IN ('idarragajohan8@gmail.com', 'madcarmo.col@gmail.com')
    AND p.role = 'admin';

  IF v_target_admins <> 2 THEN
    RAISE EXCEPTION 'ABORTADO: se esperaban 2 administradores objetivo (idarragajohan8@gmail.com, madcarmo.col@gmail.com) con role=admin; se encontraron %. Revisar antes de continuar.', v_target_admins;
  END IF;
END $$;

-- Conjunto de usuarios A CONSERVAR = los 2 emails objetivo + cualquier otro
-- role=admin (defensivo: nunca borrar un admin en silencio). ON COMMIT DROP:
-- se destruyen solas al cerrar la transacción.
CREATE TEMP TABLE _keep_users ON COMMIT DROP AS
SELECT u.id, u.email
FROM auth.users u
WHERE lower(u.email) IN ('idarragajohan8@gmail.com', 'madcarmo.col@gmail.com')
   OR EXISTS (SELECT 1 FROM public.profiles p WHERE p.id = u.id AND p.role = 'admin');

CREATE TEMP TABLE _delete_users ON COMMIT DROP AS
SELECT u.id, u.email
FROM auth.users u
WHERE u.id NOT IN (SELECT id FROM _keep_users);


-- ---------------------------------------------------------------------------
-- 1. DEVOLUCIONES  (returns.order_id / returns.profile_id son ON DELETE
--    RESTRICT → hay que borrarlas ANTES que orders y que profiles)
--    Guardadas con to_regclass: las migraciones de devoluciones podrían no
--    estar aplicadas todavía en esta base.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.return_status_history')  IS NOT NULL THEN EXECUTE 'DELETE FROM public.return_status_history'; END IF;
  IF to_regclass('public.return_item_evidence')   IS NOT NULL THEN EXECUTE 'DELETE FROM public.return_item_evidence'; END IF;
  IF to_regclass('public.return_items')           IS NOT NULL THEN EXECUTE 'DELETE FROM public.return_items'; END IF;
  IF to_regclass('public.returns')                IS NOT NULL THEN EXECUTE 'DELETE FROM public.returns'; END IF;
END $$;


-- ---------------------------------------------------------------------------
-- 2. PQRSF  (pqrsf.order_id / pqrsf.profile_id son ON DELETE SET NULL, no
--    bloquean — pero igual se borran por pedido del requisito. Hijos por
--    CASCADE; se hace explícito y guardado por si la tabla de historial no
--    existe aún.)
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF to_regclass('public.pqrsf_status_history') IS NOT NULL THEN EXECUTE 'DELETE FROM public.pqrsf_status_history'; END IF;
  IF to_regclass('public.pqrsf')                IS NOT NULL THEN EXECUTE 'DELETE FROM public.pqrsf'; END IF;
END $$;


-- ---------------------------------------------------------------------------
-- 3. PAYMENT ATTEMPTS + todo lo que cuelga de ellos
--    payment_attempts.order_id → orders es NO ACTION (no cascade) → hay que
--    borrar payment_attempts ANTES que orders.
--    stock_reservations / stock_reservation_items / checkout_recovery_tokens
--    / mailerlite_abandoned_cart_events son ON DELETE CASCADE desde
--    payment_attempts; se listan explícitos igualmente (requisito: no
--    asumir CASCADE).
-- ---------------------------------------------------------------------------
DELETE FROM public.mailerlite_abandoned_cart_events;
DELETE FROM public.checkout_recovery_tokens;
DELETE FROM public.stock_reservation_items;
DELETE FROM public.stock_reservations;
DELETE FROM public.payment_attempts;


-- ---------------------------------------------------------------------------
-- 4. PEDIDOS + dependencias
--    discount_code_redemptions.order_id → orders es NO ACTION → antes que
--    orders. order_status_history es CASCADE; order_items / payment son
--    drift → hijos primero. inventory_movements: order_id/reservation_id son
--    SET NULL (no bloquean) pero se borra TODO igual (es historial de stock
--    de productos que van a desaparecer).
-- ---------------------------------------------------------------------------
DELETE FROM public.discount_code_redemptions;
DELETE FROM public.order_status_history;
DELETE FROM public.payment;
DELETE FROM public.order_items;
DELETE FROM public.inventory_movements;
DELETE FROM public.orders;


-- ---------------------------------------------------------------------------
-- 5. CARRITOS (datos de operación/prueba; cart_items → carts es CASCADE)
-- ---------------------------------------------------------------------------
DELETE FROM public.cart_items;
DELETE FROM public.carts;


-- ---------------------------------------------------------------------------
-- 6. CLIENTES / SUSCRIPTORES DE PRUEBA  (todos menos los 2 admins)
--    Orden: primero filas que referencian profiles con NO ACTION/uniqueness
--    propia; addresses / favorites / account_password_verification_codes son
--    CASCADE desde profiles (explícitos igual). newsletter_subscribers.
--    profile_id es SET NULL — se filtra por EMAIL, no por profile_id.
-- ---------------------------------------------------------------------------
DELETE FROM public.newsletter_confirmation_tokens
WHERE lower(email) NOT IN ('idarragajohan8@gmail.com', 'madcarmo.col@gmail.com');

DELETE FROM public.newsletter_subscribers
WHERE lower(email) NOT IN ('idarragajohan8@gmail.com', 'madcarmo.col@gmail.com');

DELETE FROM public.account_password_verification_codes
WHERE profile_id IN (SELECT id FROM _delete_users);

DELETE FROM public.favorites
WHERE profile_id IN (SELECT id FROM _delete_users);

DELETE FROM public.addresses
WHERE profile_id IN (SELECT id FROM _delete_users);

DELETE FROM public.profiles
WHERE id IN (SELECT id FROM _delete_users);

-- El usuario de Auth en sí. En el SQL Editor de Supabase esto corre como
-- `postgres` y funciona (auth.identities / auth.sessions / refresh_tokens /
-- mfa_factors cuelgan de auth.users con su propio ON DELETE CASCADE del
-- esquema `auth`). Si tu rol no puede, comentar esta línea y borrar esos
-- usuarios desde el panel Authentication o la Admin API — profiles ya quedó
-- limpio arriba.
DELETE FROM auth.users
WHERE id IN (SELECT id FROM _delete_users);


-- ---------------------------------------------------------------------------
-- 7. PROMOCIONES  (antes que los productos: limpio y explícito. promotions
--    → promotion_products es CASCADE; promotions.campaign_id → campaigns es
--    SET NULL, no toca campañas.)
-- ---------------------------------------------------------------------------
DELETE FROM public.promotion_products;
DELETE FROM public.promotions;


-- ---------------------------------------------------------------------------
-- 8. COMBOS  (PRIMERO de los productos: combo_tshirt_items.tshirt_id y
--    combo_cap_items.cap_id son ON DELETE RESTRICT → no se puede borrar una
--    camiseta/gorra mientras siga dentro de un combo. Todos los hijos de
--    combo son CASCADE; explícitos igual.)
-- ---------------------------------------------------------------------------
DELETE FROM public.combo_tshirt_items;
DELETE FROM public.combo_cap_items;
DELETE FROM public.combo_images;
DELETE FROM public.combo_sizes;
DELETE FROM public.combo_categories;
DELETE FROM public.combo_tags;
DELETE FROM public.combo;


-- ---------------------------------------------------------------------------
-- 9. GORRAS  (cap_variant_stock → cap_variants CASCADE; cap_variants /
--    cap_images / cap_categories / cap_tags → cap CASCADE. order_items.
--    cap_variant_id → cap_variants es NO ACTION, pero order_items ya se
--    borró en el paso 4.)
-- ---------------------------------------------------------------------------
DELETE FROM public.cap_variant_stock;
DELETE FROM public.cap_variants;
DELETE FROM public.cap_images;
DELETE FROM public.cap_categories;
DELETE FROM public.cap_tags;
DELETE FROM public.cap;


-- ---------------------------------------------------------------------------
-- 10. CAMISETAS  (drift). favorites ya no debería tener filas de producto;
--     se limpia por si quedara alguna. tshirt_variant_stock → tshirt_variants
--     CASCADE. stock_reservation_items.variant_id → tshirt_variants es
--     RESTRICT, pero ya se borró en el paso 3. order_items.tshirt_variant_id
--     → tshirt_variants es NO ACTION, pero order_items ya se borró (paso 4).
--     `image` es la tabla drift de imágenes de camiseta (tshirt_id).
-- ---------------------------------------------------------------------------
DELETE FROM public.favorites;
DELETE FROM public.tshirt_variant_stock;
DELETE FROM public.tshirt_variants;
DO $$
BEGIN
  IF to_regclass('public.image') IS NOT NULL THEN EXECUTE 'DELETE FROM public.image'; END IF;
END $$;
DELETE FROM public.tshirt_categories;
DELETE FROM public.tshirt_genders;
DELETE FROM public.tshirt_tags;
DELETE FROM public.tshirt;


-- ---------------------------------------------------------------------------
-- 11. COLECCIONES (categories) → 0.  Todos los puentes hacia categories son
--     CASCADE; se hacen explícitos (varios ya vacíos por pasos anteriores).
-- ---------------------------------------------------------------------------
DELETE FROM public.tshirt_categories;
DELETE FROM public.cap_categories;
DELETE FROM public.combo_categories;
DELETE FROM public.category_tags;
DELETE FROM public.category_product_types;
DELETE FROM public.categories;


-- ---------------------------------------------------------------------------
-- 12. ETIQUETAS (tags) → 0.  Todos los puentes hacia tags son CASCADE.
-- ---------------------------------------------------------------------------
DELETE FROM public.tshirt_tags;
DELETE FROM public.cap_tags;
DELETE FROM public.combo_tags;
DELETE FROM public.category_tags;
DELETE FROM public.tag_product_types;
DELETE FROM public.tags;


-- ---------------------------------------------------------------------------
-- 13. VERIFICACIÓN — si algo no cuadra, RAISE EXCEPTION → ROLLBACK total
-- ---------------------------------------------------------------------------
DO $$
DECLARE
  v_tshirt INT; v_cap INT; v_combo INT;
  v_tshirt_stock INT; v_cap_stock INT; v_reservations INT; v_movements INT;
  v_orders INT; v_order_items INT; v_payment INT; v_payment_attempts INT;
  v_returns INT; v_pqrsf INT;
  v_categories INT; v_tags INT; v_promotions INT;
  v_profiles INT; v_auth_users INT; v_newsletter INT;
  v_other_admins INT;
BEGIN
  SELECT COUNT(*) INTO v_tshirt FROM public.tshirt;
  SELECT COUNT(*) INTO v_cap    FROM public.cap;
  SELECT COUNT(*) INTO v_combo  FROM public.combo;
  SELECT COUNT(*) INTO v_tshirt_stock FROM public.tshirt_variant_stock;
  SELECT COUNT(*) INTO v_cap_stock    FROM public.cap_variant_stock;
  SELECT COUNT(*) INTO v_reservations FROM public.stock_reservations;
  SELECT COUNT(*) INTO v_movements    FROM public.inventory_movements;
  SELECT COUNT(*) INTO v_orders          FROM public.orders;
  SELECT COUNT(*) INTO v_order_items     FROM public.order_items;
  SELECT COUNT(*) INTO v_payment         FROM public.payment;
  SELECT COUNT(*) INTO v_payment_attempts FROM public.payment_attempts;
  SELECT COALESCE((SELECT COUNT(*) FROM public.returns), 0) INTO v_returns;
  SELECT COALESCE((SELECT COUNT(*) FROM public.pqrsf), 0)   INTO v_pqrsf;
  SELECT COUNT(*) INTO v_categories FROM public.categories;
  SELECT COUNT(*) INTO v_tags       FROM public.tags;
  SELECT COUNT(*) INTO v_promotions FROM public.promotions;
  SELECT COUNT(*) INTO v_profiles   FROM public.profiles;
  SELECT COUNT(*) INTO v_auth_users FROM auth.users;
  SELECT COUNT(*) INTO v_newsletter FROM public.newsletter_subscribers;
  SELECT COUNT(*) INTO v_other_admins
    FROM public.profiles p JOIN auth.users u ON u.id = p.id
    WHERE p.role = 'admin'
      AND lower(u.email) NOT IN ('idarragajohan8@gmail.com', 'madcarmo.col@gmail.com');

  RAISE NOTICE '--- CONTEOS FINALES ---';
  RAISE NOTICE 'Productos: tshirt=% cap=% combo=%', v_tshirt, v_cap, v_combo;
  RAISE NOTICE 'Stock: tshirt_variant_stock=% cap_variant_stock=% stock_reservations=% inventory_movements=%', v_tshirt_stock, v_cap_stock, v_reservations, v_movements;
  RAISE NOTICE 'Pedidos: orders=% order_items=% payment=% payment_attempts=%', v_orders, v_order_items, v_payment, v_payment_attempts;
  RAISE NOTICE 'Devoluciones=% PQRSF=%', v_returns, v_pqrsf;
  RAISE NOTICE 'Colecciones(categories)=% Etiquetas(tags)=% Promociones=%', v_categories, v_tags, v_promotions;
  RAISE NOTICE 'profiles=% auth.users=% newsletter_subscribers=%', v_profiles, v_auth_users, v_newsletter;
  RAISE NOTICE 'Admins DISTINTOS de los 2 objetivo que quedan (revisar): %', v_other_admins;

  IF v_tshirt <> 0 OR v_cap <> 0 OR v_combo <> 0 THEN
    RAISE EXCEPTION 'Validación falló: quedan productos (tshirt=% cap=% combo=%)', v_tshirt, v_cap, v_combo;
  END IF;
  IF v_tshirt_stock <> 0 OR v_cap_stock <> 0 OR v_reservations <> 0 OR v_movements <> 0 THEN
    RAISE EXCEPTION 'Validación falló: queda stock/reservas/movimientos (%, %, %, %)', v_tshirt_stock, v_cap_stock, v_reservations, v_movements;
  END IF;
  IF v_orders <> 0 OR v_order_items <> 0 OR v_payment <> 0 OR v_payment_attempts <> 0 THEN
    RAISE EXCEPTION 'Validación falló: quedan pedidos/pagos (%, %, %, %)', v_orders, v_order_items, v_payment, v_payment_attempts;
  END IF;
  IF v_returns <> 0 OR v_pqrsf <> 0 THEN
    RAISE EXCEPTION 'Validación falló: quedan devoluciones=% pqrsf=%', v_returns, v_pqrsf;
  END IF;
  IF v_categories <> 0 OR v_tags <> 0 OR v_promotions <> 0 THEN
    RAISE EXCEPTION 'Validación falló: colecciones=% etiquetas=% promociones=%', v_categories, v_tags, v_promotions;
  END IF;
  IF EXISTS (
    SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id = p.id
    WHERE lower(u.email) IN ('idarragajohan8@gmail.com', 'madcarmo.col@gmail.com') AND p.role = 'admin'
    GROUP BY 1 HAVING COUNT(*) = 2
  ) IS NOT TRUE THEN
    -- (re-chequeo redundante del guard inicial)
    IF (SELECT COUNT(*) FROM public.profiles p JOIN auth.users u ON u.id = p.id
        WHERE lower(u.email) IN ('idarragajohan8@gmail.com', 'madcarmo.col@gmail.com') AND p.role = 'admin') <> 2 THEN
      RAISE EXCEPTION 'Validación falló: los 2 administradores objetivo ya no están intactos';
    END IF;
  END IF;
END $$;

-- Emails que quedan (para inspección visual antes del COMMIT). Idealmente
-- solo los 2 admins objetivo (+ cualquier otro admin que decidiste no
-- borrar). Si ves algo raro acá, hacé ROLLBACK en vez de COMMIT.
SELECT u.email, p.role, p.created_at
FROM auth.users u
LEFT JOIN public.profiles p ON p.id = u.id
ORDER BY p.role NULLS LAST, u.email;

SELECT email FROM public.newsletter_subscribers ORDER BY email;

-- ============================================================================
-- Revisá los dos SELECT de arriba y los RAISE NOTICE del bloque de
-- verificación. Si todo está OK:   COMMIT;
-- Si algo no cuadra:               ROLLBACK;
-- (Se deja COMMIT explícito abajo; si preferís revisar primero, ejecutá todo
-- MENOS la última línea y decidí a mano.)
-- ============================================================================
COMMIT;

-- ============================================================================
-- ACCIONES MANUALES QUE ESTE SQL NO HACE (y no debe hacer):
--
-- 1) STORAGE — archivos huérfanos tras borrar las filas de imágenes:
--      * Bucket `images`  : imágenes de camisetas/gorras/combos
--        (prefijos `caps/<id>/...`, `combos/<id>/...`, y las de camiseta).
--      * Bucket `return-evidence` : fotos de evidencia de devoluciones
--        (prefijo `<uid>/...`), si las migraciones de devoluciones estaban
--        aplicadas y había solicitudes.
--    Borrarlos desde Storage (panel de Supabase) o con la Storage API. No
--    afecta el funcionamiento dejarlos; solo ocupan espacio.
--
-- 2) auth.users — si la línea `DELETE FROM auth.users ...` fallara por
--    permisos de tu rol, comentala y borrá esos usuarios desde
--    Authentication → Users, o con la Admin API
--    (supabase.auth.admin.deleteUser). `profiles` ya quedó limpio.
--    Los 2 admins NUNCA están en el set a borrar.
--
-- 3) Campañas (`campaigns` / `campaign_hero_media`) — NO se tocan en este
--    script (no son datos de producto/pedido; borrar promociones ya deja
--    promotions.campaign_id en NULL). Si querés vaciarlas también, ejecutá
--    aparte, después del COMMIT:
--      BEGIN;
--        DELETE FROM public.campaign_hero_media;
--        DELETE FROM public.campaigns;
--      COMMIT;
--
-- 4) Este script se armó leyendo supabase/migrations/*.sql, no introspección
--    en vivo (no tuve acceso de lectura a la base). Por eso va TODO en una
--    transacción: cualquier FK que yo no haya previsto aborta y revierte
--    sin dañar nada — si eso pasa, mandame el mensaje de error exacto.
-- ============================================================================
