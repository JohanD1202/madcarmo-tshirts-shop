-- ============================================================
-- Migration: bootstrap admin role for madcarmo.col@gmail.com
-- ============================================================
-- Contexto:
--   - auth.users.id para madcarmo.col@gmail.com:
--       538449fd-375f-4de2-9153-ebda0751ccae
--   - public.profiles.role para ese id está en 'customer'.
--   - El trigger prevent_role_escalation (función
--     public.prevent_unauthorized_role_change()) exige que quien
--     cambie profiles.role ya sea admin (is_admin() = auth.uid()
--     con role = 'admin'). Ningún usuario, ni siquiera vía
--     service_role key (sin claim `sub`), puede saltarse esto:
--     es el comportamiento esperado y NO se debe debilitar.
--   - Por eso este cambio requiere ejecutarse con privilegios de
--     base de datos (SQL editor / migración), deshabilitando el
--     trigger solo durante esta transacción y solo para esta fila.
--
-- Seguridad:
--   - Alcance limitado a un único id explícito (WHERE id = ...).
--   - El trigger se reactiva antes de COMMIT.
--   - La función y el trigger de protección permanecen intactos
--     para cualquier cambio futuro de roles.
-- ============================================================

BEGIN;

ALTER TABLE public.profiles DISABLE TRIGGER prevent_role_escalation;

UPDATE public.profiles
SET role = 'admin'
WHERE id = '538449fd-375f-4de2-9153-ebda0751ccae';

ALTER TABLE public.profiles ENABLE TRIGGER prevent_role_escalation;

COMMIT;


-- Verificación (ejecutar por separado si se desea confirmar):
-- SELECT id, role FROM public.profiles
-- WHERE id = '538449fd-375f-4de2-9153-ebda0751ccae';
