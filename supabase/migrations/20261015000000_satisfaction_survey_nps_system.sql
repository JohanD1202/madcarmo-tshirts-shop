-- ============================================================
-- Migration: sistema de encuesta de satisfacción + NPS
-- ============================================================
-- Contexto:
--   Encuesta pública "Cuéntanos tu experiencia" (modal en el sitio + botón
--   en /centro-de-ayuda). Cada envío se persiste como una fila de
--   public.satisfaction_surveys. El Panel Admin -> Analytics agrega esas
--   filas (NPS, distribuciones, comentarios) respetando el período
--   seleccionado.
--
--   Diseño alineado EXACTAMENTE con 20261007000000_pqrsf_system.sql (no se
--   inventa ningún mecanismo nuevo):
--     - RLS: la tabla NO tiene policy de INSERT/UPDATE/DELETE para
--       anon/authenticated. La ÚNICA vía de creación es la función
--       SECURITY DEFINER public.create_satisfaction_survey (misma estrategia
--       que create_pqrsf / create_checkout_order). El Admin SOLO LEE, vía
--       policy public.is_admin() (la función unificada de 20260706000001).
--     - user_id sale SIEMPRE de auth.uid() dentro de la función (NULL para
--       visitantes sin sesión), NUNCA de un parámetro.
--     - CHECK constraints con nombre explícito: nps 0..10, dominio de
--       search_result y de purchase_motivations acotado al formulario. Un
--       valor fuera de rango lo rechaza la base, no solo la app.
--     - Inmutable: no hay trigger de UPDATE porque no hay ninguna policy de
--       UPDATE — una respuesta de encuesta no se edita nunca por esta vía.
--     - SIN datos personales: no se guarda nombre, correo, teléfono,
--       documento, dirección ni datos de pago. Solo la respuesta y, si hay
--       sesión, el user_id (para soporte / de-dup) — que NUNCA se expone en
--       Analytics.
--
--   NO envía correos: la encuesta no dispara Resend / MailerLite ni ninguna
--   notificación. Su único destino es esta tabla + Analytics.
--
--   NO toca ninguna tabla / función / policy / permiso existente. No hay
--   cambios destructivos ni borrado de datos.
-- ============================================================

BEGIN;

-- ============================================================
-- 1. TABLA public.satisfaction_surveys
-- ============================================================
CREATE TABLE public.satisfaction_surveys (
  id                    UUID PRIMARY KEY DEFAULT uuid_generate_v4(),

  -- NULL para visitantes sin cuenta. Lo fija create_satisfaction_survey
  -- desde auth.uid(), JAMÁS desde un parámetro. ON DELETE SET NULL: si el
  -- perfil se elimina, la respuesta sobrevive como dato agregado anónimo.
  user_id               UUID REFERENCES public.profiles(id) ON DELETE SET NULL,

  -- Pregunta 3 (NPS). Obligatorio, entero 0..10.
  nps_score             SMALLINT NOT NULL,

  -- Pregunta 1 (múltiple, obligatoria: al menos una). Slugs estables; las
  -- etiquetas viven en lib/surveys/survey_constants.ts.
  purchase_motivations  TEXT[] NOT NULL DEFAULT '{}',

  -- Pregunta 2 (una sola opción, obligatoria).
  search_result         TEXT NOT NULL,

  -- Pregunta 4 (texto libre, opcional). Ya normalizado/acotado por la app;
  -- el CHECK es una cota defensiva.
  improvement_message   TEXT,

  created_at            TIMESTAMPTZ NOT NULL DEFAULT NOW(),

  CONSTRAINT satisfaction_surveys_nps_score_check
    CHECK (nps_score BETWEEN 0 AND 10),

  CONSTRAINT satisfaction_surveys_search_result_check
    CHECK (search_result IN (
      'si_encontre', 'si_pero_no_talla_color', 'no_encontre',
      'no_convencieron_precios', 'solo_mirando'
    )),

  -- Al menos una motivación, como mucho las 7 del formulario. array_length
  -- de un array vacío es NULL; el COALESCE a 0 hace que el CHECK realmente
  -- RECHACE '{}' (un CHECK deja pasar la condición NULL/unknown).
  CONSTRAINT satisfaction_surveys_motivations_count_check
    CHECK (COALESCE(array_length(purchase_motivations, 1), 0) BETWEEN 1 AND 7),

  -- Todas las motivaciones dentro del dominio del formulario. `<@` = "el
  -- array de la izquierda está contenido en el de la derecha".
  CONSTRAINT satisfaction_surveys_motivations_domain_check
    CHECK (purchase_motivations <@ ARRAY[
      'mejores_precios', 'mas_tallas_colores', 'variedad_producto',
      'mejores_fotos_descripciones', 'mas_metodos_pago',
      'mas_opciones_entrega', 'planes_fidelizacion'
    ]::TEXT[]),

  CONSTRAINT satisfaction_surveys_message_len_check
    CHECK (improvement_message IS NULL OR char_length(improvement_message) <= 2000)
);

CREATE INDEX idx_satisfaction_surveys_created_at
  ON public.satisfaction_surveys (created_at DESC);
CREATE INDEX idx_satisfaction_surveys_nps_score
  ON public.satisfaction_surveys (nps_score);
-- Solo las filas con comentario, para el listado "Comentarios recientes".
CREATE INDEX idx_satisfaction_surveys_with_message
  ON public.satisfaction_surveys (created_at DESC)
  WHERE improvement_message IS NOT NULL;

COMMENT ON TABLE public.satisfaction_surveys IS
  'Respuestas de la encuesta de satisfaccion / NPS "Cuentanos tu experiencia". Sin datos personales. Se crean SOLO via create_satisfaction_survey (SECURITY DEFINER); solo el admin LEE (RLS is_admin()). No dispara correos.';
COMMENT ON COLUMN public.satisfaction_surveys.user_id IS
  'NULL para visitantes sin cuenta. Lo fija create_satisfaction_survey desde auth.uid(), nunca desde un parametro. Nunca se expone en Analytics.';
COMMENT ON COLUMN public.satisfaction_surveys.nps_score IS
  'Pregunta 3: 0..10. Detractores 0-6, Pasivos 7-8, Promotores 9-10.';
COMMENT ON COLUMN public.satisfaction_surveys.purchase_motivations IS
  'Pregunta 1 (multiple). Slugs; etiquetas en lib/surveys/survey_constants.ts.';
COMMENT ON COLUMN public.satisfaction_surveys.search_result IS
  'Pregunta 2 (unica). Uno de los 5 slugs del formulario.';
COMMENT ON COLUMN public.satisfaction_surveys.improvement_message IS
  'Pregunta 4 (opcional). Texto libre normalizado y acotado a 2000 chars por la app.';

-- ============================================================
-- 2. RLS + GRANTS (mínimo privilegio)
-- ============================================================
ALTER TABLE public.satisfaction_surveys ENABLE ROW LEVEL SECURITY;

-- Admin: SOLO lectura (listar respuestas y calcular estadísticas en el Panel
-- Analytics). No FOR ALL: el admin tampoco edita ni borra respuestas por
-- esta vía; una encuesta es un registro histórico inmutable.
DROP POLICY IF EXISTS "admin reads satisfaction surveys" ON public.satisfaction_surveys;
CREATE POLICY "admin reads satisfaction surveys"
  ON public.satisfaction_surveys FOR SELECT
  USING (public.is_admin());

-- Sin ninguna otra policy: anon y authenticated (no-admin) no pueden
-- SELECT / INSERT / UPDATE / DELETE vía PostgREST. La creación pública va
-- EXCLUSIVAMENTE por create_satisfaction_survey (SECURITY DEFINER, abajo),
-- que corre con los privilegios del owner y no depende de estos grants.

-- Grants explícitos (requisito: "revisar explicitamente los grants",
-- "evitar GRANT innecesarios a anon / authenticated"):
--   * anon         -> NINGÚN privilegio de tabla. Su único contacto con esta
--                     tabla es a través de la RPC.
--   * authenticated -> SOLO SELECT (necesario para que la sesión del admin
--                     llegue a evaluar la policy is_admin(); un authenticated
--                     no-admin pasa el grant pero la RLS no le devuelve
--                     ninguna fila). SIN INSERT / UPDATE / DELETE.
--   * service_role  -> no se toca (no se usa este cliente para esta tabla).
REVOKE ALL ON public.satisfaction_surveys FROM anon;
REVOKE ALL ON public.satisfaction_surveys FROM authenticated;
GRANT SELECT ON public.satisfaction_surveys TO authenticated;

-- ============================================================
-- 3. create_satisfaction_survey — ÚNICA vía de creación (pública)
-- ============================================================
-- SECURITY DEFINER: user_id sale SIEMPRE de auth.uid() (NULL para
-- invitados), nunca de un parámetro — mismo criterio que create_pqrsf.
-- Segunda capa de validación sobre lo que ya valida la app en
-- lib/surveys/survey_constants.ts: nunca se confía solo en el navegador.
-- RETURNS void: no devuelve la fila ni ningún dato -> el cliente no puede
-- convertir esta función en un mecanismo de lectura o de modificación.
CREATE OR REPLACE FUNCTION public.create_satisfaction_survey(
  p_nps_score            INT,
  p_purchase_motivations  TEXT[],
  p_search_result         TEXT,
  p_improvement_message   TEXT DEFAULT NULL
)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_user_id      UUID := auth.uid();
  v_motivations  TEXT[];
  v_message      TEXT;
  v_allowed      TEXT[] := ARRAY[
    'mejores_precios', 'mas_tallas_colores', 'variedad_producto',
    'mejores_fotos_descripciones', 'mas_metodos_pago',
    'mas_opciones_entrega', 'planes_fidelizacion'
  ]::TEXT[];
BEGIN
  -- NPS: entero 0..10 obligatorio.
  IF p_nps_score IS NULL THEN
    RAISE EXCEPTION 'La puntuacion NPS es obligatoria';
  END IF;
  IF p_nps_score < 0 OR p_nps_score > 10 THEN
    RAISE EXCEPTION 'La puntuacion NPS debe estar entre 0 y 10';
  END IF;

  -- Motivaciones: no NULL, deduplicadas, dentro del dominio, al menos una.
  SELECT COALESCE(array_agg(DISTINCT m), ARRAY[]::TEXT[])
    INTO v_motivations
    FROM unnest(COALESCE(p_purchase_motivations, ARRAY[]::TEXT[])) AS m
   WHERE m = ANY (v_allowed);

  IF array_length(v_motivations, 1) IS NULL THEN
    RAISE EXCEPTION 'Selecciona al menos una motivacion de compra valida';
  END IF;

  -- search_result: una de las 5 opciones.
  IF p_search_result IS NULL OR p_search_result NOT IN (
    'si_encontre', 'si_pero_no_talla_color', 'no_encontre',
    'no_convencieron_precios', 'solo_mirando'
  ) THEN
    RAISE EXCEPTION 'Respuesta invalida para "Encontraste lo que buscabas"';
  END IF;

  -- Comentario: opcional, recortado a 2000 chars (la app ya normaliza).
  v_message := NULLIF(btrim(COALESCE(p_improvement_message, '')), '');
  IF v_message IS NOT NULL AND char_length(v_message) > 2000 THEN
    v_message := left(v_message, 2000);
  END IF;

  INSERT INTO public.satisfaction_surveys (
    user_id, nps_score, purchase_motivations, search_result, improvement_message
  ) VALUES (
    v_user_id, p_nps_score, v_motivations, p_search_result, v_message
  );
END;
$$;

COMMENT ON FUNCTION public.create_satisfaction_survey(INT, TEXT[], TEXT, TEXT) IS
  'Unica via de creacion de una respuesta de encuesta de satisfaccion. SECURITY DEFINER: user_id = auth.uid() (NULL para invitados). Valida NPS 0..10, motivaciones dentro del dominio (>=1) y search_result. RETURNS void: no expone datos. No envia correos.';

REVOKE ALL ON FUNCTION public.create_satisfaction_survey(INT, TEXT[], TEXT, TEXT) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.create_satisfaction_survey(INT, TEXT[], TEXT, TEXT) TO anon, authenticated;

COMMIT;

-- ============================================================
-- VERIFICACIÓN MANUAL (SQL Editor de Supabase, tras aplicar)
-- ============================================================
--   -- Inserta OK:
--   SELECT public.create_satisfaction_survey(
--     9, ARRAY['mejores_precios','variedad_producto'], 'si_encontre', '  Todo bien  ');
--
--   -- Rechaza NPS fuera de rango / sin motivaciones / search_result inválido:
--   SELECT public.create_satisfaction_survey(11, ARRAY['mejores_precios'], 'si_encontre'); -- ERROR
--   SELECT public.create_satisfaction_survey(5,  ARRAY[]::text[],           'si_encontre'); -- ERROR
--   SELECT public.create_satisfaction_survey(5,  ARRAY['x'],                'foo');         -- ERROR
--
--   -- anon / authenticated NO pueden leer la tabla:
--   SET ROLE anon;          SELECT * FROM public.satisfaction_surveys;  -- permiso denegado
--   SET ROLE authenticated; SELECT * FROM public.satisfaction_surveys;  -- 0 filas (RLS)
--   RESET ROLE;
--
--   -- Grants de la tabla (esperado: SELECT solo para authenticated):
--   SELECT grantee, privilege_type FROM information_schema.role_table_grants
--   WHERE table_schema='public' AND table_name='satisfaction_surveys'
--     AND grantee IN ('anon','authenticated');
--
--   -- EXECUTE de la RPC (esperado: solo anon + authenticated, no PUBLIC):
--   SELECT grantee, privilege_type FROM information_schema.routine_privileges
--   WHERE specific_schema='public' AND routine_name='create_satisfaction_survey';
-- ============================================================
