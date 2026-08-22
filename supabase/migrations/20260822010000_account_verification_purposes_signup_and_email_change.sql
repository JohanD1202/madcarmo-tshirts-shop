-- ============================================================
-- Migration: purposes 'signup' y 'change_email' + columna new_email
-- ============================================================
-- Contexto:
--   account_password_verification_codes (20260807000000 + purpose en
--   20260809000000) ya cubre 'set_password' y 'account_recovery' con el
--   mismo mecanismo de código de 6 dígitos (hash, expiración, intentos,
--   cooldown — ver lib/services/account_verification_service.ts). Este
--   cambio generaliza esa misma tabla para dos flujos nuevos, en vez de
--   crear tablas nuevas:
--
--   - 'signup': verificación de correo al registrarse (Registro). El
--     profile_id existe desde el momento en que se crea la cuenta pendiente
--     (ver lib/services/account_signup_service.ts — el trigger
--     handle_new_user, ver 20260726160000_remove_customer_table_phase2.sql,
--     crea la fila de profiles automáticamente al crearse el auth.users),
--     así que no hace falta relajar la FK de profile_id.
--
--   - 'change_email': cambio de correo desde Mi Cuenta -> Autenticación. A
--     diferencia de los demás purposes, el código se envía al correo NUEVO
--     (no al actual de la cuenta) y el servidor necesita recordar cuál era
--     ese correo nuevo al momento de validar el código (nunca confiar en un
--     correo que mande el formulario en el paso de confirmación) — de ahí
--     la columna `new_email`, NULL para el resto de purposes.
-- ============================================================

BEGIN;

ALTER TABLE public.account_password_verification_codes
  DROP CONSTRAINT IF EXISTS account_password_verification_codes_purpose_check;

ALTER TABLE public.account_password_verification_codes
  ADD CONSTRAINT account_password_verification_codes_purpose_check
    CHECK (purpose IN ('set_password', 'account_recovery', 'signup', 'change_email'));

ALTER TABLE public.account_password_verification_codes
  ADD COLUMN IF NOT EXISTS new_email TEXT;

COMMENT ON TABLE public.account_password_verification_codes IS 'Códigos de verificación de 6 dígitos para "Definir contraseña", "Olvidé mi Contraseña", "Registro" y "Cambiar Correo" — ver columna purpose. RLS deny-all: solo accesible vía service_role.';
COMMENT ON COLUMN public.account_password_verification_codes.purpose IS 'A qué flujo pertenece el código: set_password, account_recovery, signup (registro) o change_email. Un código de un purpose nunca es válido para otro.';
COMMENT ON COLUMN public.account_password_verification_codes.new_email IS 'Solo para purpose=change_email: el correo nuevo al que se envió este código. NULL para el resto de purposes. El servidor lee este valor (nunca uno que mande el formulario) para saber qué correo aplicar tras validar el código.';

COMMIT;
