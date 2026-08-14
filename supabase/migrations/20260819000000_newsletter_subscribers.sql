-- ============================================================
-- Migration: Newsletter (suscriptores + tokens de confirmación por enlace)
-- ============================================================
-- Contexto:
--   Footer -> "Suscríbete a nuestro Newsletter" y Mi Cuenta -> Datos
--   personales -> "Quiero recibir el boletín informativo con promociones"
--   confirman la suscripción con un enlace de un solo clic enviado por
--   correo (Resend) — NO con el código de 6 dígitos que sí siguen usando
--   los flujos de autenticación (Registro, Olvidé mi contraseña, Definir
--   contraseña — ver account_password_verification_codes,
--   lib/services/account_verification_service.ts). El Newsletter tiene su
--   propio mecanismo de token, aislado a propósito (ver
--   lib/services/newsletter_confirmation_service.ts): no comparte tabla ni
--   código con el sistema de OTP de auth, para que un cambio en uno nunca
--   pueda afectar al otro.
--
--   Por qué una tabla propia y no reutilizar/extender ninguna tabla de
--   auth: account_password_verification_codes tiene profile_id UUID NOT
--   NULL REFERENCES profiles(id) — cada código pertenece a una cuenta de
--   Madcarmo que ya existe. El Newsletter es exactamente lo contrario:
--   cualquier visitante puede suscribirse desde el Footer sin tener cuenta
--   en Madcarmo. Forzar profile_id NOT NULL sería incompatible con ese
--   caso, y volverlo NULLable ahí debilitaría la garantía de integridad que
--   hoy protege los flujos de contraseña. Se opta por tablas propias, keyed
--   por email en minúsculas en vez de profile_id — mismo nivel de
--   seguridad (RLS deny-all, hash sha256 del secreto, expiración, un solo
--   uso), identidad distinta.
--
--   newsletter_subscribers es la lista real (separada de los tokens, igual
--   que profiles está separado de auth.users): un email pasa por
--   'pending' (pidió el enlace, todavía no hizo clic) a 'confirmed' (clic
--   válido) o queda en 'pending' indefinidamente si nunca confirma — nunca
--   contamina la lista oficial porque esa lista siempre filtra
--   status = 'confirmed' (ver getConfirmedSubscriberEmails en
--   lib/services/newsletter_service.ts, preparado para Admin -> Promociones,
--   sin UI todavía). 'unsubscribed' es el estado tras desmarcar el checkbox
--   en Mi Cuenta — no se borra la fila (se conserva el historial de
--   subscribed_at/confirmed_at), simplemente deja de contar como
--   suscriptor activo.
--
--   UNIQUE sobre lower(email): un mismo correo nunca tiene dos filas,
--   sin importar mayúsculas/minúsculas — volver a suscribirse (incluso tras
--   desuscribirse) reutiliza la misma fila vía UPSERT en vez de crear una
--   nueva (ver upsertPendingNewsletterSubscription).
--
--   profile_id acá SÍ es nullable (a diferencia de la tabla de códigos de
--   contraseña): vínculo best-effort a la cuenta de Madcarmo cuando quien
--   se suscribe tiene sesión iniciada (Mi Cuenta, o Footer con sesión
--   activa) — nunca es la clave primaria de identidad de esta tabla (esa es
--   el email), así que puede quedar NULL para visitantes sin cuenta.
-- ============================================================

BEGIN;

CREATE TABLE public.newsletter_subscribers (
  id              UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email           TEXT NOT NULL,
  profile_id      UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  status          TEXT NOT NULL DEFAULT 'pending'
                    CHECK (status IN ('pending', 'confirmed', 'unsubscribed')),
  subscribed_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  confirmed_at    TIMESTAMPTZ,
  unsubscribed_at TIMESTAMPTZ,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX newsletter_subscribers_email_key ON public.newsletter_subscribers (lower(email));
CREATE INDEX ON public.newsletter_subscribers (profile_id) WHERE profile_id IS NOT NULL;
-- Índice parcial: la única consulta por status que hace la app es "dame los
-- confirmados" (getConfirmedSubscriberEmails, preparado para el futuro envío
-- de promociones desde Admin) — no hay ninguna pantalla que liste pending/
-- unsubscribed.
CREATE INDEX ON public.newsletter_subscribers (status) WHERE status = 'confirmed';

COMMENT ON TABLE public.newsletter_subscribers IS 'Lista de suscriptores al Newsletter (Footer y Mi Cuenta comparten esta tabla). status distingue pending (pidió el enlace, sin confirmar) de confirmed (clic válido) y unsubscribed (se dio de baja). Solo confirmed cuenta como suscriptor activo. RLS deny-all: solo accesible vía service_role.';
COMMENT ON COLUMN public.newsletter_subscribers.email IS 'Siempre en minúsculas (normalizado por el servicio antes de insertar/actualizar) — la UNIQUE de abajo usa lower(email) como defensa adicional.';
COMMENT ON COLUMN public.newsletter_subscribers.profile_id IS 'Vínculo best-effort a profiles cuando quien se suscribe tiene sesión iniciada. NULL para visitantes sin cuenta Madcarmo — nunca es la clave de identidad de esta tabla (esa es email).';
COMMENT ON COLUMN public.newsletter_subscribers.status IS 'pending = pidió el enlace de confirmación y no ha hecho clic; confirmed = confirmó por el enlace; unsubscribed = se dio de baja (desde Mi Cuenta). Solo confirmed es un suscriptor activo.';
COMMENT ON COLUMN public.newsletter_subscribers.subscribed_at IS 'Última vez que este email inició (o reinició) el proceso de suscripción — se actualiza en cada solicitud de enlace, no solo en el INSERT original.';

ALTER TABLE public.newsletter_subscribers ENABLE ROW LEVEL SECURITY;

-- Sin CREATE POLICY a propósito, igual que account_password_verification_codes:
-- RLS sin policies deniega todo a anon/authenticated. Toda lectura/escritura
-- pasa por Server Actions con createAdminClient() (ver
-- lib/services/newsletter_service.ts) — nunca una consulta directa desde el
-- navegador. Esto es lo que además impide que la lista de suscriptores sea
-- públicamente consultable.

-- ------------------------------------------------------------
-- Tokens de confirmación del Newsletter (enlace de un solo clic) — mismo
-- nivel de seguridad que account_password_verification_codes (hash sha256
-- del secreto, nunca en texto plano; expiración; un solo uso; RLS
-- deny-all), pero:
--   * keyed por email (lower-cased) en vez de profile_id — ver
--     justificación arriba de por qué esto vive en tabla propia.
--   * se busca por token_hash (UNIQUE), no por email: al hacer clic en el
--     enlace del correo solo se conoce el token, nunca el email del que
--     lo generó — buscar por hash es lo único posible y además evita tener
--     que revelar más de un token vivo por email al listar.
--   * sin `attempts`/límite de intentos: a diferencia de un código de 6
--     dígitos (10^6 combinaciones, adivinable por fuerza bruta si no se
--     limitan intentos), el token es de 256 bits — no tiene sentido
--     "intentar" adivinarlo, así que no hay nada que contar ni limitar.
-- ------------------------------------------------------------

CREATE TABLE public.newsletter_confirmation_tokens (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  email       TEXT NOT NULL,
  token_hash  TEXT NOT NULL,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX newsletter_confirmation_tokens_token_hash_key ON public.newsletter_confirmation_tokens (token_hash);
CREATE INDEX ON public.newsletter_confirmation_tokens (lower(email));

COMMENT ON TABLE public.newsletter_confirmation_tokens IS 'Tokens de un solo uso para confirmar una suscripción al Newsletter mediante el enlace del correo (Footer y Mi Cuenta). Distinto del OTP de 6 dígitos de autenticación: token de 256 bits generado con crypto.randomBytes, sin límite de intentos (no es adivinable por fuerza bruta). RLS deny-all: solo accesible vía service_role.';
COMMENT ON COLUMN public.newsletter_confirmation_tokens.email IS 'Se compara siempre en minúsculas (lower(email), ver índice) — el servicio normaliza antes de insertar/consultar.';
COMMENT ON COLUMN public.newsletter_confirmation_tokens.token_hash IS 'sha256(token) — nunca se guarda el token en texto plano; el token en claro solo vive en la URL del correo enviado al usuario.';
COMMENT ON COLUMN public.newsletter_confirmation_tokens.used_at IS 'Marca el token como consumido (clic válido, o invalidado por la emisión de un token más nuevo para el mismo email) — un token usado nunca vuelve a confirmar la suscripción, se maneja de forma idempotente (ver consumeNewsletterConfirmationToken).';

ALTER TABLE public.newsletter_confirmation_tokens ENABLE ROW LEVEL SECURITY;

-- Sin CREATE POLICY a propósito: mismo motivo que arriba.

COMMIT;
