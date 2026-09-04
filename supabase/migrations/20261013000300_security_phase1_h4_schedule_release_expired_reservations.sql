-- ============================================================
-- SEGURIDAD — FASE 1 · H4 (HIGH)
-- Agenda la liberación periódica de reservas de stock expiradas
-- ============================================================
-- Hallazgo (auditoría): `public.release_expired_stock_reservations()` existe
-- y está bien implementada (SKIP LOCKED + `transition_stock_reservation`
-- idempotente + savepoint por reserva), pero NO tiene ningún scheduler ni
-- caller: el único `cron.schedule` del repo es `mailerlite-abandoned-carts`
-- (20260924000100), y ningún código de la app la invoca. Consecuencias:
--   * `tshirt_variant_stock.reserved` / `cap_variant_stock.reserved` son
--     contadores ALMACENADOS; `available = on_hand - reserved` se calcula al
--     leer, sin descontar reservas `active` con `expires_at` ya vencido.
--   * `finalize_wompi_payment_attempt` solo transiciona la reserva cuando
--     llega un evento de Wompi para ESE intento. Si el comprador cierra la
--     pestaña en Wompi, no llega ningún evento y la reserva queda `active`
--     para siempre -> el stock queda bloqueado de forma permanente.
--   * Un atacante puede llamar `prepare_wompi_payment` en bucle (sin auth,
--     sin límite — ver H3) y dejar `available = 0` en todo el catálogo de
--     forma permanente.
--
-- ACCIÓN (mínima — opción preferida del pedido: pg_cron directo, ya
-- disponible y usado en este proyecto): se agenda un job de pg_cron que
-- ejecuta `SELECT public.release_expired_stock_reservations();` CADA MINUTO.
--   * La función es SQL puro sin dependencias externas -> pg_cron la llama
--     directamente, sin HTTP, sin pg_net, sin secreto, sin Route Handler
--     (a diferencia del barrido de MailerLite, que sí necesita HTTP porque
--     la API key vive solo en Next.js).
--   * El job corre como el rol dueño del cron (postgres/superusuario en
--     Supabase), que no está sujeto a los GRANT: `release_expired_stock_
--     reservations` sigue SIN estar otorgada a anon/authenticated (no se
--     toca su GRANT — sigue siendo `service_role` only).
--   * TTL de reserva vigente: 15 min (stock_reservation_settings). Un
--     barrido cada minuto libera como mucho ~1 min después del vencimiento.
--
-- Reprogramable: si el job ya existe (re-aplicar la migración, o si el
-- operador ya lo había creado a mano con este mismo nombre), se
-- desprograma y se vuelve a crear -> nunca queda duplicado.
--
-- NO toca: `release_expired_stock_reservations()` en sí, ni
-- `reserve_tshirt_variant_stock` / `reserve_cap_variant_stock` /
-- `transition_stock_reservation` / `prepare_wompi_payment` /
-- `finalize_wompi_payment_attempt` / disponibilidad. Solo AÑADE el
-- scheduler que faltaba. (Una mitigación adicional de "lazy expiration" en
-- las funciones de reserva/disponibilidad sería una fase de hardening
-- posterior — aquí se evita para no tocar rutas críticas del checkout.)
--
-- Requiere pg_cron (ya habilitado: 20260924000100_abandoned_cart_mailerlite_cron.sql).
-- ============================================================

BEGIN;

CREATE EXTENSION IF NOT EXISTS pg_cron;

-- Desprograma cualquier instancia previa con este nombre (idempotencia).
SELECT cron.unschedule('release-expired-stock-reservations')
WHERE EXISTS (
  SELECT 1 FROM cron.job WHERE jobname = 'release-expired-stock-reservations'
);

-- Cada minuto. Job pequeño e idempotente (SKIP LOCKED): si una ejecución se
-- solapa con la siguiente sobre las mismas filas, la segunda simplemente las
-- omite.
SELECT cron.schedule(
  'release-expired-stock-reservations',
  '* * * * *',
  $cron$ SELECT public.release_expired_stock_reservations(); $cron$
);

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   -- 1. El job existe y está activo:
--   SELECT jobid, jobname, schedule, active, command
--   FROM cron.job WHERE jobname = 'release-expired-stock-reservations';
--
--   -- 2. Tras un par de minutos, hubo ejecuciones sin error:
--   SELECT status, return_message, start_time
--   FROM cron.job_run_details
--   WHERE jobid = (SELECT jobid FROM cron.job WHERE jobname = 'release-expired-stock-reservations')
--   ORDER BY start_time DESC LIMIT 5;
--
--   -- 3. Ver supabase/manual_verification/security_phase1.sql para la
--   --    prueba funcional completa (reserva -> expira -> release -> stock
--   --    vuelve; reserva vigente -> NO se libera).
-- ============================================================
