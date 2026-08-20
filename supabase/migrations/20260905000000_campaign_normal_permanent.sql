-- ============================================================
-- Campaña "normal" — permanente, sin fechas ni contador
-- ============================================================
-- Contexto:
--   "normal" (antes "otro", ver 20260904000000_campaign_type_normal.sql) pasa
--   a ser la campaña/base visual de la tienda: se comporta como configuración
--   permanente mientras esté seleccionada (is_active = TRUE), sin fecha de
--   inicio/fin ni contador — a diferencia del resto de tipos, que siguen
--   exigiendo ambas fechas como hasta ahora.
--
-- Diseño:
--   1. starts_at/ends_at pasan de NOT NULL a nullable — solo campañas
--      "normal" pueden dejarlos en NULL, reforzado por el nuevo CHECK
--      campaigns_normal_dates_null (el resto de tipos sigue exigiendo ambas
--      fechas, igual que antes).
--   2. Filas "normal" existentes (migradas desde "otro") se limpian a NULL
--      ANTES de agregar el CHECK, para no dejar ninguna en violación.
--   3. campaigns_no_overlap (EXCLUDE USING gist) se recrea con
--      `WHERE (campaign_type <> 'normal')`: filas "normal" (fechas NULL)
--      quedan fuera del chequeo de solapamiento — no tiene sentido
--      "solaparse" con una campaña sin fechas, y de todas formas nunca
--      compite con una campaña con fechas por el mismo instante (eso lo
--      resuelve getActiveCampaign en aplicación, dando prioridad a la
--      campaña con fechas vigente sobre "normal").
--   4. Único índice parcial campaigns_normal_single_active: como mucho una
--      fila "normal" puede tener is_active = TRUE a la vez, mismo espíritu
--      que campaigns_no_overlap para el resto de tipos (evita ambigüedad de
--      cuál es "la" campaña base). getActiveCampaign() además hace
--      order()+limit(1) como respaldo defensivo, igual que ya hace para el
--      resto de campañas.
--
-- No incluido a propósito:
--   - No se tocan countdown_text/countdown_bg_color/countdown_text_color a
--     nivel de columna (ya eran nullable desde 20260813000000/20260815000000)
--     — el admin (CampaignForm.tsx) deja de enviarlos para "normal" y el
--     Header deja de leerlos para este tipo (ver getActiveCampaign /
--     Header.tsx), así que valores viejos ahí nunca se muestran. No se
--     borran para no destruir datos sin necesidad.
-- ============================================================

BEGIN;

ALTER TABLE public.campaigns
  ALTER COLUMN starts_at DROP NOT NULL,
  ALTER COLUMN ends_at DROP NOT NULL;

UPDATE public.campaigns
  SET starts_at = NULL, ends_at = NULL
  WHERE campaign_type = 'normal';

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_normal_dates_null CHECK (
    (campaign_type = 'normal' AND starts_at IS NULL AND ends_at IS NULL)
    OR (campaign_type <> 'normal' AND starts_at IS NOT NULL AND ends_at IS NOT NULL)
  );

ALTER TABLE public.campaigns
  DROP CONSTRAINT campaigns_no_overlap;

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_no_overlap EXCLUDE USING gist (
    tstzrange(starts_at, ends_at, '[]') WITH &&
  ) WHERE (campaign_type <> 'normal');

CREATE UNIQUE INDEX campaigns_normal_single_active
  ON public.campaigns (campaign_type)
  WHERE campaign_type = 'normal' AND is_active;

COMMENT ON CONSTRAINT campaigns_normal_dates_null ON public.campaigns IS 'La campaña "normal" (base permanente de la tienda) nunca tiene starts_at/ends_at; el resto de tipos siempre los exige, igual que antes de esta migración.';
COMMENT ON CONSTRAINT campaigns_no_overlap ON public.campaigns IS 'Evita solapamiento de fechas entre campañas con fecha (campaign_type <> ''normal''): garantiza que como máximo una de ellas cubra cualquier instante dado. Las filas "normal" (sin fechas) quedan fuera de este chequeo.';
COMMENT ON INDEX public.campaigns_normal_single_active IS 'Como mucho una campaña "normal" puede estar activa (is_active = TRUE) a la vez — es la base permanente de la tienda, no tiene sentido tener dos vigentes simultáneamente.';
COMMENT ON COLUMN public.campaigns.starts_at IS 'NULL únicamente para campaign_type = ''normal'' (permanente, sin fecha de inicio). Para el resto de tipos es obligatorio, reforzado por campaigns_normal_dates_null.';
COMMENT ON COLUMN public.campaigns.ends_at IS 'NULL únicamente para campaign_type = ''normal'' (permanente, sin fecha de fin). Para el resto de tipos es obligatorio, reforzado por campaigns_normal_dates_null.';

COMMIT;
