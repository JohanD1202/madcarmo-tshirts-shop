-- ============================================================
-- Migration: account addresses
-- ============================================================
-- Contexto:
--   Sección "Direcciones" de Mi Cuenta permite guardar múltiples
--   direcciones reutilizables por perfil. No existía ninguna tabla para
--   esto: checkout_database_refactor.sql dejó explícitamente fuera de
--   alcance una "Tabla addresses independiente (sin funcionalidad que la
--   use)" — esa funcionalidad ahora existe, así que se crea aquí.
--
--   Mismos nombres de columna que orders.shipping_* (department, city,
--   address, neighborhood, complement) para que el checkout pueda
--   autocompletarse con una dirección guardada sin mapear nombres.
--   recipient_name es obligatorio (a quién va dirigida esta dirección),
--   igual que orders.recipient_name.
--
--   label: nombre con el que el usuario identifica la dirección en la UI
--   (ej. "Casa", "Trabajo") — puramente de presentación, no participa en
--   ningún cálculo ni se copia a `orders`.
--
--   is_default: como máximo UNA dirección predeterminada por perfil.
--   Se garantiza en dos capas independientes (ver más abajo):
--     1. Un índice único parcial (profile_id) WHERE is_default = TRUE,
--        que a nivel de Postgres hace físicamente imposible que existan
--        dos filas con is_default = TRUE para el mismo profile_id, sin
--        importar por qué camino se haya intentado escribirlas (incluso
--        un UPDATE directo desde el cliente que se salte la función de
--        abajo).
--     2. La función public.set_default_address(), que es la única forma
--        pensada para cambiar cuál dirección es la predeterminada: hace
--        row-locking explícito (SELECT ... FOR UPDATE) sobre todas las
--        direcciones del perfil antes de tocar nada, así que dos
--        llamadas concurrentes para el mismo perfil quedan serializadas
--        por Postgres (la segunda espera a que la primera termine) en
--        vez de intercalarse — sin este lock, dos "set default"
--        concurrentes podrían terminar dejando dos filas en TRUE (ver
--        comentario dentro de la función).
-- ============================================================

BEGIN;

CREATE TABLE public.addresses (
  id             UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  profile_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  label          TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  department     TEXT NOT NULL,
  city           TEXT NOT NULL,
  address        TEXT NOT NULL,
  neighborhood   TEXT NOT NULL,
  complement     TEXT,
  is_default     BOOLEAN NOT NULL DEFAULT FALSE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX ON public.addresses (profile_id);

-- Índice único PARCIAL (solo indexa filas is_default = TRUE): dos filas
-- con is_default = FALSE nunca chocan entre sí, así que como máximo una
-- fila por profile_id puede tener is_default = TRUE. Ver capa 1 en el
-- comentario de arriba.
CREATE UNIQUE INDEX addresses_one_default_per_profile
  ON public.addresses (profile_id)
  WHERE is_default = TRUE;

COMMENT ON TABLE public.addresses IS 'Direcciones guardadas por el usuario en Mi Cuenta. Independiente de orders.shipping_* (que congela la dirección al momento de cada pedido).';
COMMENT ON COLUMN public.addresses.label IS 'Nombre con el que el usuario identifica la dirección (ej. "Casa", "Trabajo"). Solo presentación.';
COMMENT ON COLUMN public.addresses.is_default IS 'Como máximo una fila TRUE por profile_id (ver índice addresses_one_default_per_profile). Cambiar cuál lo es debe hacerse vía public.set_default_address(), no con UPDATE directo.';

ALTER TABLE public.addresses ENABLE ROW LEVEL SECURITY;

-- Dueño gestiona sus propias direcciones. Mismo patrón que
-- order_status_history / orders: profile_id = auth.uid().
CREATE POLICY "owner selects own addresses"
  ON public.addresses FOR SELECT
  USING (profile_id = auth.uid());

CREATE POLICY "owner inserts own addresses"
  ON public.addresses FOR INSERT
  WITH CHECK (profile_id = auth.uid());

CREATE POLICY "owner updates own addresses"
  ON public.addresses FOR UPDATE
  USING (profile_id = auth.uid())
  WITH CHECK (profile_id = auth.uid());

CREATE POLICY "owner deletes own addresses"
  ON public.addresses FOR DELETE
  USING (profile_id = auth.uid());

CREATE POLICY "admin manages all addresses"
  ON public.addresses FOR ALL
  USING (public.is_admin());

-- Reutiliza public.set_updated_at(), ya creada en
-- 20260727000001_categories_seo_lifecycle.sql.
CREATE TRIGGER set_addresses_updated_at
BEFORE UPDATE ON public.addresses
FOR EACH ROW
EXECUTE FUNCTION public.set_updated_at();

-- ============================================================
-- set_default_address — único camino soportado para cambiar cuál
-- dirección es la predeterminada (ver capa 2 en el comentario de arriba
-- del archivo).
-- ============================================================
-- SECURITY INVOKER (default, sin declarar explícitamente): corre con los
-- privilegios de quien llama, así que las políticas RLS de arriba siguen
-- aplicando normalmente — no hace falta repetir la validación de dueño a
-- mano, salvo el WHERE profile_id = auth.uid() explícito de abajo, que es
-- defensa en profundidad (mismo criterio que el resto de este proyecto:
-- ver getAddressesByProfile/deleteAddress en addresses_service.ts).
--
-- Por qué el SELECT ... FOR UPDATE es necesario (y no basta con las dos
-- sentencias UPDATE solas): sin el lock, dos llamadas concurrentes
-- set_default_address(A) y set_default_address(B) para el mismo perfil
-- podrían intercalarse así (partiendo de C como predeterminada):
--   Tx1: UPDATE ... SET is_default = FALSE WHERE is_default = TRUE AND id <> A  -- limpia C
--   Tx2: UPDATE ... SET is_default = FALSE WHERE is_default = TRUE AND id <> B  -- ya no hay nada que limpiar (no ve el commit de Tx1 todavía, pero tampoco encuentra ninguna fila propia en TRUE)
--   Tx1: UPDATE ... SET is_default = TRUE WHERE id = A                          -- A queda TRUE
--   Tx2: UPDATE ... SET is_default = TRUE WHERE id = B                          -- B queda TRUE también
-- Resultado: A y B ambas TRUE (el índice único parcial evitaría que esto
-- persista silenciosamente, pero terminaría en un error de unique
-- violation para uno de los dos usuarios en vez de un resultado
-- predecible). El SELECT ... FOR UPDATE sobre TODAS las direcciones del
-- perfil obliga a que la segunda transacción espere a que la primera
-- termine (Postgres bloquea en el lock de fila) antes de leer nada,
-- eliminando la ventana de carrera.
CREATE OR REPLACE FUNCTION public.set_default_address(p_address_id UUID)
RETURNS VOID
LANGUAGE plpgsql
SET search_path = public
AS $$
BEGIN
  PERFORM 1 FROM public.addresses WHERE profile_id = auth.uid() FOR UPDATE;

  UPDATE public.addresses
  SET is_default = FALSE
  WHERE profile_id = auth.uid() AND is_default = TRUE;

  UPDATE public.addresses
  SET is_default = TRUE
  WHERE id = p_address_id AND profile_id = auth.uid();

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Dirección no encontrada';
  END IF;
END;
$$;

COMMENT ON FUNCTION public.set_default_address IS 'Único camino soportado para marcar una dirección como predeterminada: desmarca las demás del mismo perfil de forma atómica (ver comentario de la función). SECURITY INVOKER: sigue sujeto a RLS, auth.uid() decide de quién son las direcciones.';

REVOKE ALL ON FUNCTION public.set_default_address FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.set_default_address TO authenticated;

COMMIT;
