-- ============================================================
-- Migration: purpose en account_password_verification_codes
-- ============================================================
-- Contexto:
--   account_password_verification_codes (20260807000000, YA EJECUTADA)
--   solo servía a "Definir contraseña" (Mi Cuenta -> Autenticación). El
--   nuevo flujo "Olvidé mi Contraseña" (/recuperar-contrasena, ver
--   lib/services/account_recovery_service.ts) necesita el mismo mecanismo
--   de código de 6 dígitos (hash, expiración, intentos, cooldown), pero
--   para recuperar acceso SIN sesión previa en vez de para cambiar la
--   contraseña de una sesión ya autenticada.
--
--   En vez de crear una segunda tabla idéntica, se generaliza esta con
--   `purpose`: los mismos análisis de seguridad de 20260807000000 (RLS
--   deny-all, hash sha256, expiración, límite de intentos, cooldown de
--   reenvío) aplican igual de bien a ambos casos. Lo único que hacía
--   falta era que un código vivo de un propósito nunca invalide ni se
--   confunda con uno del otro propósito para el mismo usuario — de ahí
--   que el servicio (account_verification_service.ts) siempre resuelva
--   attempts/expiración/invalidación con (profile_id, purpose) juntos,
--   nunca solo profile_id.
--
--   DEFAULT 'set_password' en la columna nueva: backfill automático e
--   implícito de cualquier fila existente (todas pertenecen al flujo
--   original, el único que existía hasta ahora) sin necesitar un UPDATE
--   explícito.
-- ============================================================

BEGIN;

ALTER TABLE public.account_password_verification_codes
  ADD COLUMN IF NOT EXISTS purpose TEXT NOT NULL DEFAULT 'set_password'
    CHECK (purpose IN ('set_password', 'account_recovery'));

-- Reemplaza el índice original (solo profile_id) por uno compuesto:
-- (profile_id, purpose) es como el servicio busca/invalida el "código
-- vivo" de cada flujo de forma independiente (ver getLatestUnusedCode).
DROP INDEX IF EXISTS public.account_password_verification_codes_profile_id_idx;
CREATE INDEX IF NOT EXISTS account_password_verification_codes_profile_id_purpose_idx
  ON public.account_password_verification_codes (profile_id, purpose);

COMMENT ON TABLE public.account_password_verification_codes IS 'Códigos de verificación de 6 dígitos para "Definir contraseña" (Mi Cuenta) y "Olvidé mi Contraseña" (recuperación de acceso) — ver columna purpose. RLS deny-all: solo accesible vía service_role.';
COMMENT ON COLUMN public.account_password_verification_codes.purpose IS 'A qué flujo pertenece el código: set_password (Mi Cuenta, requiere sesión) o account_recovery (recuperar acceso, sin sesión previa). Un código de un purpose nunca es válido para el otro.';

COMMIT;
