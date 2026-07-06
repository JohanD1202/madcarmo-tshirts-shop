-- ============================================================
-- Migration: unify admin authorization under profiles.role
-- ============================================================
-- Contexto:
--   - is_admin() dependía de public.admin.
--   - profiles.role será la única fuente de verdad para admins.
--   - Se elimina la tabla public.admin después de migrar la lógica.
--   - Se corrige el bug de auto-escalación de roles.
--
-- Seguridad:
--   - Los usuarios pueden actualizar sus datos propios.
--   - Solo administradores pueden modificar roles.
--   - Las funciones SECURITY DEFINER tienen search_path explícito.
-- ============================================================


-- ============================================================
-- PARTE 1 — Unificación de autorización + cierre de escalación
-- ============================================================

BEGIN;


-- ============================================================
-- 1. Nueva fuente de verdad para administración
--
-- Antes:
--   is_admin() -> public.admin
--
-- Ahora:
--   is_admin() -> profiles.role = 'admin'
--
-- Mantiene:
--   - mismo nombre
--   - mismo retorno boolean
--   - compatibilidad con policies existentes
-- ============================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.profiles
    WHERE id = auth.uid()
      AND role = 'admin'
  );
$$;


-- ============================================================
-- 2. Protección contra cambios no autorizados de role
--
-- Evita:
--   UPDATE profiles
--   SET role = 'admin'
--
-- realizado por usuarios normales.
--
-- Solo un admin existente puede cambiar roles.
-- ============================================================

CREATE OR REPLACE FUNCTION public.prevent_unauthorized_role_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN

  IF NEW.role IS DISTINCT FROM OLD.role
     AND NOT public.is_admin() THEN
    RAISE EXCEPTION 'Only an admin can change role';
  END IF;

  RETURN NEW;

END;
$$;


DROP TRIGGER IF EXISTS prevent_role_escalation
ON public.profiles;


CREATE TRIGGER prevent_role_escalation
BEFORE UPDATE ON public.profiles
FOR EACH ROW
EXECUTE FUNCTION public.prevent_unauthorized_role_change();


COMMIT;



-- ============================================================
-- PARTE 2 — Eliminación de tabla legacy
--
-- Ejecutar solamente después de verificar que:
--   1. is_admin() funciona correctamente.
--   2. Los admins siguen accediendo al panel.
--   3. Usuarios normales no pueden cambiar role.
--
-- public.admin ya no tiene referencias.
-- ============================================================

BEGIN;

DROP TABLE IF EXISTS public.admin;

COMMIT;