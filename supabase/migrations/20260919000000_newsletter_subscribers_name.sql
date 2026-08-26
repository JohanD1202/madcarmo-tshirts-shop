-- ============================================================
-- Migration: newsletter_subscribers.name — nombre del suscriptor
-- ============================================================
-- Contexto:
--   El modal "SUSCRÍBETE" (y el resto de puntos de entrada que comparten
--   NewsletterSubscribeForm.tsx: Footer, Mi Cuenta) ahora piden Nombre
--   además de Email. El nombre se guarda junto con la solicitud
--   (upsertPendingNewsletterSubscription) para que siga disponible cuando
--   el usuario confirme el correo, momento en el que se sincroniza con
--   MailerLite como el campo estándar `fields.name` — el que alimenta la
--   personalización $name en el correo de bienvenida ya diseñado ahí.
--
--   NULLABLE a propósito (no NOT NULL): filas creadas ANTES de esta
--   migración no tienen nombre y no hay ningún valor real con el que
--   completarlas retroactivamente — forzar NOT NULL con un DEFAULT
--   inventado (ej. '') sería peor que dejarlo NULL (mailerlite_client.ts ya
--   omite `fields.name` del payload cuando es NULL, en vez de mandarle una
--   cadena vacía a MailerLite). El requisito de "obligatorio" se aplica
--   donde sí puede exigirse de verdad: en requestNewsletterSubscriptionAction
--   (server-side, antes de cualquier INSERT/UPSERT nuevo) — ninguna
--   solicitud NUEVA puede completarse sin nombre.
-- ============================================================

BEGIN;

ALTER TABLE public.newsletter_subscribers
  ADD COLUMN IF NOT EXISTS name TEXT;

COMMENT ON COLUMN public.newsletter_subscribers.name IS 'Nombre ingresado en el formulario de Newsletter (obligatorio para solicitudes nuevas, ver requestNewsletterSubscriptionAction). NULL solo en filas creadas antes de este campo. Se envía a MailerLite como fields.name (campo estándar, alimenta $name) al confirmar el correo — nunca antes.';

COMMIT;
