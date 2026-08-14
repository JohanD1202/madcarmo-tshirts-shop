-- ============================================================
-- Migration: purpose en newsletter_confirmation_tokens (confirm/unsubscribe)
-- ============================================================
-- Contexto:
--   La desuscripción del Newsletter por enlace (botón "Desuscribirme" al pie
--   de los correos) reutiliza la misma tabla/mecanismo de tokens que ya
--   usa la confirmación de suscripción (20260819000000_newsletter_subscribers.sql)
--   en vez de crear una tabla nueva — mismo nivel de seguridad (hash sha256,
--   RLS deny-all, service_role únicamente), misma forma de generar/hashear/
--   consumir un token, distinto propósito. Se distingue con `purpose`, igual
--   patrón que account_password_verification_codes.purpose
--   ('set_password' / 'account_recovery', ver 20260809000000).
--
--   DEFAULT 'confirm' aplica automáticamente a las filas existentes (todos
--   los tokens creados hasta ahora son de confirmación) sin necesidad de un
--   UPDATE separado.
--
--   Los tokens de 'unsubscribe' NO se invalidan entre sí al emitir uno
--   nuevo (a diferencia de 'confirm'): cada correo del Newsletter lleva su
--   propio enlace de desuscripción (ver getNewsletterUnsubscribeUrl en
--   lib/services/newsletter_confirmation_service.ts) y todos deben seguir
--   funcionando de forma independiente — enviar un correo nuevo nunca debe
--   romper el enlace de "Desuscribirme" de un correo anterior que el
--   destinatario todavía no ha abierto. Por eso también tienen una
--   expiración mucho más larga (ver UNSUBSCRIBE_TOKEN_EXPIRATION_MINUTES).
-- ============================================================

BEGIN;

ALTER TABLE public.newsletter_confirmation_tokens
  ADD COLUMN purpose TEXT NOT NULL DEFAULT 'confirm'
    CHECK (purpose IN ('confirm', 'unsubscribe'));

COMMENT ON COLUMN public.newsletter_confirmation_tokens.purpose IS 'confirm = confirmar una suscripción pendiente (botón "CONFIRMAR MI SUSCRIPCIÓN"); unsubscribe = cancelar una suscripción (enlace "Desuscribirme" al pie de los correos del Newsletter). Mismo mecanismo de token, distinto efecto al consumirlo.';

COMMIT;
