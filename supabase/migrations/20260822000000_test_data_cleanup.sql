-- ============================================================
-- Migration: limpieza de datos de prueba (pre-lanzamiento Wompi)
-- ============================================================
-- Contexto:
--   Madcarmo va a comenzar la integración real de pagos con Wompi. Esta
--   migración limpia ÚNICAMENTE datos de prueba acumulados durante
--   desarrollo — pedidos, usuarios de prueba, camisetas de más,
--   colecciones y etiquetas. NO modifica estructura, funciones, triggers,
--   policies ni RPCs.
--
-- Alcance (en este orden, por dependencias de FK):
--   1. orders y todo lo que cuelga de un pedido (order_items, payment,
--      order_status_history).
--   2. Los 5 usuarios de prueba (profiles + auth.users) y sus datos en
--      addresses / favorites / newsletter_subscribers /
--      newsletter_confirmation_tokens / account_password_verification_codes.
--   3. Todas las camisetas EXCEPTO 5 de género Hombre elegidas al azar
--      (con sus variantes, imágenes y vínculo de género intactos).
--   4. Categorías (Colecciones) -> 0 filas.
--   5. Tags -> 0 filas.
--
-- Verificado contra el esquema real (no solo contra las migraciones:
-- orders/order_items/payment/tshirt_variants/image tienen drift — se
-- crearon fuera de una migración versionada, ver comentario en
-- types/database.ts) antes de escribir esto: conteos actuales, columnas y
-- ON DELETE de cada FK relevante se confirmaron con consultas de solo
-- lectura contra la base real.
--
-- No incluido a propósito (fuera del alcance pedido):
--   - Archivos ya subidos a Supabase Storage para las camisetas
--     eliminadas: esta migración borra las filas de `image` (metadata/URL),
--     no los archivos del bucket. Quedan huérfanos en Storage — inocuos,
--     pero liberar ese espacio es un paso aparte, fuera de una migración
--     de datos SQL.
--   - genders, campaigns, promotions, coupons, shipping_rates,
--     newsletter_settings: no se tocan — no son datos de prueba señalados
--     en la tarea (varios ya están vacíos hoy de todas formas).
-- ============================================================

BEGIN;

-- ============================================================
-- 1. PEDIDOS
-- ============================================================
DELETE FROM public.order_status_history;
DELETE FROM public.payment;
DELETE FROM public.order_items;
DELETE FROM public.orders;


-- ============================================================
-- 2. USUARIOS DE PRUEBA
-- ============================================================
-- auth.users es la fuente de verdad de a qué perfiles corresponde cada
-- email — se resuelve acá adentro (nunca UUIDs hardcodeados) para que la
-- migración siga siendo correcta aunque los ids cambien entre entornos.
CREATE TEMP TABLE test_user_ids AS
SELECT id, email
FROM auth.users
WHERE email IN (
  'ceci@gmail.com',
  'daniel@gmail.com',
  'id@gmail.com',
  'johan@gmail.com',
  'johan2@gmail.com'
);

-- Defensivo: aborta si no aparecen EXACTAMENTE los 5 correos esperados —
-- ni de más (por si algún email coincidiera con alguien real), ni de
-- menos (por si alguno ya no existe y el resto merece revisión manual).
DO $$
DECLARE
  found_count INT;
BEGIN
  SELECT COUNT(*) INTO found_count FROM test_user_ids;
  IF found_count <> 5 THEN
    RAISE EXCEPTION 'Migración abortada: se esperaban 5 usuarios de prueba, se encontraron %', found_count;
  END IF;
END $$;

-- Defensivo adicional: aborta si alguno de estos 5 es admin (nunca debería
-- pasar — los 5 son 'customer' hoy — pero si alguna vez alguien promoviera
-- por error uno de estos correos, esta migración no debe borrarlo en
-- silencio).
DO $$
DECLARE
  admin_count INT;
BEGIN
  SELECT COUNT(*) INTO admin_count
  FROM public.profiles p
  JOIN test_user_ids u ON u.id = p.id
  WHERE p.role = 'admin';

  IF admin_count > 0 THEN
    RAISE EXCEPTION 'Migración abortada: % de los usuarios de prueba tiene role = admin', admin_count;
  END IF;
END $$;

DELETE FROM public.addresses
WHERE profile_id IN (SELECT id FROM test_user_ids);

DELETE FROM public.favorites
WHERE profile_id IN (SELECT id FROM test_user_ids);

DELETE FROM public.account_password_verification_codes
WHERE profile_id IN (SELECT id FROM test_user_ids);

DELETE FROM public.newsletter_subscribers
WHERE email IN (SELECT email FROM test_user_ids);

DELETE FROM public.newsletter_confirmation_tokens
WHERE email IN (SELECT email FROM test_user_ids);

DELETE FROM public.profiles
WHERE id IN (SELECT id FROM test_user_ids);

-- Elimina el usuario de Supabase Auth en sí (auth.identities/sessions/
-- refresh_tokens/mfa_factors cuelgan de auth.users con su propio ON DELETE
-- CASCADE, gestionado por el esquema `auth` de Supabase — no hace falta
-- tocarlos aparte).
DELETE FROM auth.users
WHERE id IN (SELECT id FROM test_user_ids);


-- ============================================================
-- 3. CAMISETAS — conservar 5 de Hombre al azar
-- ============================================================
-- El género se representa vía tabla puente (tshirt_genders -> genders),
-- no como columna directa en `tshirt` (ver
-- 20260729000000_tshirt_categories_genders_many_to_many.sql) — de ahí el
-- JOIN en vez de un WHERE gender = 'hombre'.
CREATE TEMP TABLE tshirts_to_keep AS
SELECT t.id
FROM public.tshirt t
JOIN public.tshirt_genders tg ON tg.tshirt_id = t.id
JOIN public.genders g ON g.id = tg.gender_id
WHERE g.slug = 'hombre'
ORDER BY random()
LIMIT 5;

DO $$
DECLARE
  kept_count INT;
BEGIN
  SELECT COUNT(*) INTO kept_count FROM tshirts_to_keep;
  IF kept_count <> 5 THEN
    RAISE EXCEPTION 'Migración abortada: se esperaban 5 camisetas de Hombre para conservar, se encontraron %', kept_count;
  END IF;
END $$;

DELETE FROM public.tshirt_variants
WHERE tshirt_id NOT IN (SELECT id FROM tshirts_to_keep);

DELETE FROM public.image
WHERE tshirt_id NOT IN (SELECT id FROM tshirts_to_keep);

DELETE FROM public.tshirt_genders
WHERE tshirt_id NOT IN (SELECT id FROM tshirts_to_keep);

DELETE FROM public.favorites
WHERE tshirt_id NOT IN (SELECT id FROM tshirts_to_keep);

DELETE FROM public.promotion_products
WHERE tshirt_id IS NOT NULL
  AND tshirt_id NOT IN (SELECT id FROM tshirts_to_keep);

DELETE FROM public.tshirt
WHERE id NOT IN (SELECT id FROM tshirts_to_keep);


-- ============================================================
-- 4. COLECCIONES (categories) -> 0
-- ============================================================
-- Incluye también las 5 camisetas conservadas: el requisito pide
-- Colecciones = 0 sin excepción, así que esas 5 quedan sin categoría
-- asignada (sí conservan género, variantes e imágenes).
DELETE FROM public.tshirt_categories;
DELETE FROM public.category_tags;
DELETE FROM public.promotion_products WHERE category_id IS NOT NULL;
DELETE FROM public.categories;


-- ============================================================
-- 5. TAGS -> 0
-- ============================================================
DELETE FROM public.tshirt_tags;
DELETE FROM public.promotion_products WHERE tag_id IS NOT NULL;
DELETE FROM public.tags;


-- ============================================================
-- 8. VALIDACIÓN FINAL — si algo no cuadra, se revierte TODA la migración
-- ============================================================
DO $$
DECLARE
  v_orders INT;
  v_order_items INT;
  v_payment INT;
  v_test_users INT;
  v_tshirts INT;
  v_tshirts_hombre INT;
  v_categories INT;
  v_tags INT;
BEGIN
  SELECT COUNT(*) INTO v_orders FROM public.orders;
  SELECT COUNT(*) INTO v_order_items FROM public.order_items;
  SELECT COUNT(*) INTO v_payment FROM public.payment;
  SELECT COUNT(*) INTO v_test_users FROM auth.users
    WHERE email IN ('ceci@gmail.com','daniel@gmail.com','id@gmail.com','johan@gmail.com','johan2@gmail.com');
  SELECT COUNT(*) INTO v_tshirts FROM public.tshirt;
  SELECT COUNT(*) INTO v_tshirts_hombre
    FROM public.tshirt t
    JOIN public.tshirt_genders tg ON tg.tshirt_id = t.id
    JOIN public.genders g ON g.id = tg.gender_id AND g.slug = 'hombre';
  SELECT COUNT(*) INTO v_categories FROM public.categories;
  SELECT COUNT(*) INTO v_tags FROM public.tags;

  IF v_orders <> 0 OR v_order_items <> 0 OR v_payment <> 0 THEN
    RAISE EXCEPTION 'Validación falló: orders=% order_items=% payment=% (esperado 0/0/0)', v_orders, v_order_items, v_payment;
  END IF;
  IF v_test_users <> 0 THEN
    RAISE EXCEPTION 'Validación falló: quedan % usuarios de prueba en auth.users', v_test_users;
  END IF;
  IF v_tshirts <> 5 THEN
    RAISE EXCEPTION 'Validación falló: tshirt = % (esperado 5)', v_tshirts;
  END IF;
  IF v_tshirts_hombre <> 5 THEN
    RAISE EXCEPTION 'Validación falló: camisetas de Hombre = % (esperado 5)', v_tshirts_hombre;
  END IF;
  IF v_categories <> 0 THEN
    RAISE EXCEPTION 'Validación falló: categories = % (esperado 0)', v_categories;
  END IF;
  IF v_tags <> 0 THEN
    RAISE EXCEPTION 'Validación falló: tags = % (esperado 0)', v_tags;
  END IF;
END $$;

-- Tablas TEMP de trabajo de esta transacción (no son tablas del esquema de
-- la aplicación — se destruyen igual al cerrar la sesión; se listan acá
-- solo por prolijidad).
DROP TABLE test_user_ids;
DROP TABLE tshirts_to_keep;

COMMIT;
