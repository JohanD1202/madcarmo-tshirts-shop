-- ============================================================
-- Migration: account password verification codes
-- ============================================================
-- Contexto:
--   Sección "Autenticación" de Mi Cuenta ("Definir contraseña") necesita
--   verificar la identidad del usuario con un código de 6 dígitos enviado
--   por correo (Resend, plantillas Madcarmo) antes de dejarlo establecer
--   una contraseña vía Supabase Auth.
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
--
--   NOTA: esta migración ya fue ejecutada contra Supabase (confirmado
--   empíricamente: el REST de PostgREST responde 200 al tabla sin la
--   columna `purpose`) — por eso NO se edita in-place para agregar
--   `purpose` (esta migración es historia inmutable de lo que ya corrió).
--   La generalización para "Olvidé mi Contraseña" vive en
--   20260809000000_account_verification_codes_purpose.sql, como ALTER
--   TABLE aparte.
-- ============================================================

BEGIN;

CREATE TABLE public.account_password_verification_codes (
  id          UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id  UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  code_hash   TEXT NOT NULL,
  attempts    SMALLINT NOT NULL DEFAULT 0,
  expires_at  TIMESTAMPTZ NOT NULL,
  used_at     TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ON public.account_password_verification_codes (profile_id);

COMMENT ON TABLE public.account_password_verification_codes IS 'Códigos de verificación de 6 dígitos para el flujo "Definir contraseña" de Mi Cuenta. RLS deny-all: solo accesible vía service_role.';
COMMENT ON COLUMN public.account_password_verification_codes.code_hash IS 'sha256(código) — nunca se guarda el código en texto plano.';
COMMENT ON COLUMN public.account_password_verification_codes.attempts IS 'Intentos fallidos de verificación; el servicio invalida el código tras superar el límite.';
COMMENT ON COLUMN public.account_password_verification_codes.used_at IS 'Marca el código como consumido (éxito, reemplazo por uno nuevo, o límite de intentos superado) — un código usado nunca vuelve a aceptarse.';

ALTER TABLE public.account_password_verification_codes ENABLE ROW LEVEL SECURITY;

-- Sin CREATE POLICY a propósito: RLS sin policies deniega todo a
-- anon/authenticated. Únicamente el service_role (que ignora RLS) puede
-- leer o escribir esta tabla.

COMMIT;
