-- ============================================================
-- Migration: account password verification codes
-- ============================================================
-- Contexto:
--   Sección "Autenticación" de Mi Cuenta ("Definir contraseña") necesita
--   verificar la identidad del usuario con un código de 6 dígitos enviado
--   por correo (Resend, plantillas Madcarmo) antes de dejarlo establecer
--   una contraseña vía Supabase Auth.
--
--   Esta misma tabla también sirve al flujo "Olvidé mi Contraseña"
--   (/recuperar-contrasena, ver lib/services/account_recovery_service.ts):
--   mismo mecanismo (código de 6 dígitos, hash, expiración, intentos,
--   cooldown), pero para recuperar acceso sin sesión previa en vez de para
--   cambiar la contraseña de una sesión ya autenticada. En vez de crear una
--   segunda tabla idéntica, se generaliza con la columna `purpose`
--   (`set_password` | `account_recovery`): los dos análisis de seguridad
--   de abajo (RLS deny-all, hash, expiración, intentos, cooldown) aplican
--   igual de bien a ambos casos — lo único que hacía falta era que un
--   código vivo de un propósito nunca invalide ni se confunda con uno del
--   otro propósito para el mismo usuario, de ahí que attempts/expiración/
--   invalidación se resuelvan siempre con (profile_id, purpose) juntos,
--   nunca solo profile_id.
--
--   Por qué una tabla nueva y no user_metadata/app_metadata de Supabase
--   Auth: app_metadata es legible por el propio usuario autenticado desde
--   el cliente (supabase.auth.getUser()) — no es un secreto de servidor,
--   solo tiene escritura restringida. Un código de 6 dígitos tiene apenas
--   1.000.000 de combinaciones: cualquier hash estándar (sha256) de eso se
--   rompe por fuerza bruta offline en menos de un segundo si el atacante
--   puede leerlo. Guardarlo en metadata equivaldría a exponer el código en
--   texto plano al navegador de una sesión comprometida, justo el
--   escenario que se quiere evitar. Supabase Auth tampoco ofrece un OTP
--   nativo que se pueda enviar con nuestro propio proveedor de correo
--   (Resend) y plantilla (su OTP usa el SMTP/plantillas de Supabase).
--
--   Por eso esta tabla es RLS deny-by-default: NINGUNA policy para
--   anon/authenticated. Solo alcanzable con el cliente service_role
--   (createAdminClient(), ver lib/services/account_verification_service.ts),
--   igual patrón que get_admin_emails / order_notifications_service.ts.
--   code_hash guarda sha256(código), nunca el código en claro.
--
--   Reglas de negocio (en el servicio, no acá): como mucho un código sin
--   usar por profile_id — generar uno nuevo invalida (used_at = now()) el
--   anterior. attempts cuenta intentos fallidos de verificación (límite en
--   el servicio) para frenar fuerza bruta en línea.
-- ============================================================

BEGIN;

CREATE TABLE public.account_password_verification_codes (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  purpose     TEXT NOT NULL DEFAULT 'set_password' CHECK (purpose IN ('set_password', 'account_recovery')),
  code_hash   TEXT NOT NULL,
  attempts    SMALLINT NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- (profile_id, purpose) juntos, no solo profile_id: cada propósito busca/
-- invalida su propio "código vivo" de forma independiente (ver
-- getLatestUnusedCode en account_verification_service.ts).
CREATE INDEX ON public.account_password_verification_codes (profile_id, purpose);

COMMENT ON TABLE public.account_password_verification_codes IS 'Códigos de verificación de 6 dígitos para "Definir contraseña" (Mi Cuenta) y "Olvidé mi Contraseña" (recuperación de acceso) — ver columna purpose. RLS deny-all: solo accesible vía service_role.';
COMMENT ON COLUMN public.account_password_verification_codes.purpose IS 'A qué flujo pertenece el código: set_password (Mi Cuenta, requiere sesión) o account_recovery (recuperar acceso, sin sesión previa). Un código de un purpose nunca es válido para el otro.';
COMMENT ON COLUMN public.account_password_verification_codes.code_hash IS 'sha256(código) — nunca se guarda el código en texto plano.';
COMMENT ON COLUMN public.account_password_verification_codes.attempts IS 'Intentos fallidos de verificación; el servicio invalida el código tras superar el límite.';
COMMENT ON COLUMN public.account_password_verification_codes.used_at IS 'Marca el código como consumido (éxito, reemplazo por uno nuevo, o límite de intentos superado) — un código usado nunca vuelve a aceptarse.';

ALTER TABLE public.account_password_verification_codes ENABLE ROW LEVEL SECURITY;

-- Sin CREATE POLICY a propósito: RLS sin policies deniega todo a
-- anon/authenticated. Únicamente el service_role (que ignora RLS) puede
-- leer o escribir esta tabla.

COMMIT;
