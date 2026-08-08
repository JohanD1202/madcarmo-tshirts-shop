-- ============================================================
-- campaigns — countdown_text (reemplaza home_message)
-- ============================================================
-- Contexto:
--   home_message (20260810000000_campaigns.sql) fue una prueba mínima para
--   confirmar que el Home podía reflejar la campaña activa, antes de que
--   existiera la barra de contador (CampaignCountdownBar.tsx). Ya no se usa
--   en ningún lugar del código (se confirmó por búsqueda antes de esta
--   migración) — se reemplaza por countdown_text, el texto que acompaña al
--   contador en el Header (ver getCampaignCountdownText en
--   lib/utils/campaign_status.ts, que cae a `name` si countdown_text es
--   NULL/vacío, nunca a la etiqueta del tipo como hacía home_message).
-- ============================================================

BEGIN;

ALTER TABLE public.campaigns
  ADD COLUMN countdown_text TEXT;

COMMENT ON COLUMN public.campaigns.countdown_text IS 'Texto opcional junto al contador en el Header (ver CampaignCountdownBar.tsx). Si es NULL/vacío, se usa el nombre de la campaña (ver getCampaignCountdownText).';

ALTER TABLE public.campaigns
  DROP COLUMN home_message;

COMMIT;
