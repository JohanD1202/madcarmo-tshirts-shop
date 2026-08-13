-- ============================================================
-- Migration: Corrige el UNIQUE de newsletter_subscribers.email
-- ============================================================
-- Contexto:
--   20260819000000_newsletter_subscribers.sql creó únicamente un índice
--   único sobre la EXPRESIÓN lower(email):
--
--     CREATE UNIQUE INDEX newsletter_subscribers_email_key
--       ON public.newsletter_subscribers (lower(email));
--
--   upsertPendingNewsletterSubscription (lib/services/newsletter_service.ts)
--   hace `.upsert(data, { onConflict: 'email' })`, que PostgREST traduce a
--   `INSERT ... ON CONFLICT (email) DO UPDATE ...`. Postgres exige que el
--   target de ON CONFLICT coincida exactamente con un constraint/índice
--   único sobre esa(s) MISMA(S) columna(s) literal(es) — un índice sobre la
--   expresión lower(email) NO satisface ON CONFLICT (email). Resultado:
--   todo intento de suscribirse (incluso con la tabla ya creada) fallaba
--   con el error de Postgres 42P10 ("there is no unique or exclusion
--   constraint matching the ON CONFLICT specification"), envuelto por el
--   servicio como AppError('No se pudo registrar la suscripción', '42P10').
--
--   Reproducido en vivo contra el proyecto real vía REST API:
--     POST /rest/v1/newsletter_subscribers?on_conflict=email
--     -> 400 {"code":"42P10","message":"there is no unique or exclusion
--        constraint matching the ON CONFLICT specification"}
--   Un INSERT simple (sin upsert) a la misma tabla, con las mismas columnas,
--   sí funciona (201) — confirma que la tabla/columnas/tipos/RLS con
--   service_role están correctos y el único problema es el tipo de
--   constraint usado para el upsert.
--
--   Fix: reemplazar el índice sobre la expresión por un UNIQUE constraint
--   sobre la columna `email` en sí. Es seguro porque toda la capa de
--   servicio (newsletter_service.ts, newsletter_confirmation_service.ts)
--   normaliza el email a minúsculas ANTES de cada lectura/escritura
--   (normalizeEmail()) y esas tablas tienen RLS deny-all (solo
--   service_role, nunca una escritura directa desde el navegador que pueda
--   saltarse esa normalización) — así que un UNIQUE plano sobre `email`
--   sigue garantizando, en la práctica, unicidad case-insensitive, y ahora
--   sí sirve como arbiter válido para `ON CONFLICT (email)`.
--
--   No se modifica la migración 20260819000000 ya aplicada (ver instrucción
--   de no alterar migraciones ya ejecutadas) — esta es una migración nueva
--   y aditiva.
-- ============================================================

BEGIN;

DROP INDEX IF EXISTS public.newsletter_subscribers_email_key;

ALTER TABLE public.newsletter_subscribers
  ADD CONSTRAINT newsletter_subscribers_email_key UNIQUE (email);

COMMENT ON CONSTRAINT newsletter_subscribers_email_key ON public.newsletter_subscribers IS 'UNIQUE sobre la columna email (no una expresión) para que sirva de arbiter a upsert(..., { onConflict: "email" }) en upsertPendingNewsletterSubscription. El email siempre llega normalizado a minúsculas desde el servicio (normalizeEmail()), así que esto sigue siendo, en la práctica, único de forma case-insensitive.';

COMMIT;
