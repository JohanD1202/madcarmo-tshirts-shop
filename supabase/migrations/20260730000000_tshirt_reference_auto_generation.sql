-- ============================================================
-- Migration: referencia autogenerada por camiseta (MDC-0001...)
-- ============================================================
-- Contexto:
--   El negocio necesita un identificador corto y estable por camiseta (ej.
--   para hablar con soporte/proveedores) que NUNCA se edite a mano, nunca
--   se duplique, y nunca se reutilice aunque la camiseta se elimine (a
--   diferencia de `slug`, que sí puede regenerarse). El UUID (`id`) sigue
--   siendo la referencia interna real (carrito, checkout, order_items);
--   `reference` es solo una etiqueta legible hacia afuera.
--
-- Alcance:
--   1. `tshirt_reference_seq`: fuente de verdad del contador. Una SEQUENCE
--      nunca retrocede ni reutiliza un valor ya consumido, ni siquiera si
--      la fila que lo consumió se borra o si la transacción que llamó a
--      nextval() hace rollback — exactamente el contrato pedido ("nunca
--      reutilizar referencias antiguas", "si se elimina una camiseta, su
--      referencia queda reservada").
--   2. `tshirt.reference TEXT UNIQUE NOT NULL`, formato `MDC-0001`.
--      Backfill determinístico en orden de creación para las camisetas
--      existentes (recorrido fila por fila, igual que el backfill de slug
--      en 20260727000000, para que el orden de asignación sea reproducible).
--   3. Trigger BEFORE INSERT (`set_tshirt_reference`): asigna SIEMPRE
--      `reference` desde la secuencia, ignorando cualquier valor que venga
--      en el INSERT — un cliente no puede "reservar" ni elegir su propia
--      referencia ni siquiera al crear la camiseta.
--   4. Trigger BEFORE UPDATE (`prevent_tshirt_reference_change`): rechaza
--      cualquier UPDATE que cambie `reference`, sin importar quién lo
--      ejecute (admin, service role, API pública) — mismo patrón que
--      `prevent_unauthorized_role_change` sobre `profiles.role` (ver
--      20260706000001_unify_admin_authorization.sql). Esto es
--      intencionalmente independiente de RLS: `tshirt` es drift (nunca
--      tuvo policies versionadas en este repo), así que la protección real
--      no puede depender de auditar policies fuera de control de
--      versiones — el trigger la garantiza a nivel de tabla pase lo que
--      pase con RLS o con quién ejecute la query.
--
-- No incluido a propósito:
--   - No se toca `id` (sigue siendo la PK/FK real) ni `slug` (SEO,
--     regenerable — `reference` no lo es).
-- ============================================================

BEGIN;

CREATE SEQUENCE IF NOT EXISTS public.tshirt_reference_seq;

ALTER TABLE public.tshirt
  ADD COLUMN reference TEXT;

-- Backfill: una fila a la vez, en orden de creación, consumiendo la
-- secuencia real para que quede correctamente posicionada de cara a la
-- primera camiseta nueva que se cree después de esta migración.
DO $$
DECLARE
  rec RECORD;
BEGIN
  FOR rec IN SELECT id FROM public.tshirt ORDER BY created_at, id LOOP
    UPDATE public.tshirt
    SET reference = 'MDC-' || lpad(nextval('public.tshirt_reference_seq')::text, 4, '0')
    WHERE id = rec.id;
  END LOOP;
END $$;

ALTER TABLE public.tshirt
  ALTER COLUMN reference SET NOT NULL,
  ADD CONSTRAINT tshirt_reference_key UNIQUE (reference);

COMMENT ON COLUMN public.tshirt.reference IS 'Identificador corto autogenerado (MDC-0001...), gestionado exclusivamente por el sistema. Nunca editable (ver triggers set_tshirt_reference / prevent_tshirt_reference_change) ni reutilizable (respaldado por tshirt_reference_seq, que nunca retrocede ni repite un valor).';

-- Genera la referencia SIEMPRE desde la secuencia, sin importar qué venga
-- en el INSERT (columna protegida: ni el admin ni una API pública pueden
-- elegir o reservar su propia referencia).
CREATE OR REPLACE FUNCTION public.set_tshirt_reference()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  NEW.reference := 'MDC-' || lpad(nextval('public.tshirt_reference_seq')::text, 4, '0');
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tshirt_set_reference ON public.tshirt;

CREATE TRIGGER tshirt_set_reference
BEFORE INSERT ON public.tshirt
FOR EACH ROW
EXECUTE FUNCTION public.set_tshirt_reference();

-- Bloquea cualquier UPDATE que intente cambiar reference, sin excepción —
-- ni siquiera un admin o el service role pueden editarla directamente.
CREATE OR REPLACE FUNCTION public.prevent_tshirt_reference_change()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NEW.reference IS DISTINCT FROM OLD.reference THEN
    RAISE EXCEPTION 'tshirt.reference no es editable: es generada y administrada exclusivamente por el sistema';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS tshirt_prevent_reference_change ON public.tshirt;

CREATE TRIGGER tshirt_prevent_reference_change
BEFORE UPDATE ON public.tshirt
FOR EACH ROW
EXECUTE FUNCTION public.prevent_tshirt_reference_change();

COMMIT;
