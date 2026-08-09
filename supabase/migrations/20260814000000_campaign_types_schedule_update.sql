-- ============================================================
-- Catálogo de campañas — horarios predeterminados 2026 + Night Sale
-- ============================================================
-- Contexto:
--   El admin de campañas va a incorporar horarios predeterminados por
--   campaign_type (ver lib/constants/campaign_default_schedules.ts) y un
--   tipo nuevo "Night Sale" (activo solo 6:00 PM-6:00 AM, ver
--   lib/utils/night_sale.ts). Aprovechando el cambio de catálogo, se
--   consolidan 'partido_de_colombia' y 'dia_de_la_independencia' en un
--   único tipo genérico 'colombia' (mismo propósito: cualquier evento
--   relacionado con Colombia — partido, independencia, 7 de agosto,
--   etc. — sin fecha fija que amerite un tipo dedicado cada uno).
--
-- Diseño:
--   1. Se quita el CHECK de campaign_type (nombre auto-generado por
--      Postgres para el CHECK inline de 20260810000000_campaigns.sql:
--      "<tabla>_<columna>_check").
--   2. Se migran las filas existentes de 'partido_de_colombia' y
--      'dia_de_la_independencia' a 'colombia' ANTES de recrear el CHECK
--      — así ninguna campaña ya creada queda con un valor inválido ni se
--      rompe (siguen funcionando exactamente igual, solo cambia su
--      etiqueta a "Colombia").
--   3. Se recrea el CHECK con la lista final: se agregan 'colombia',
--      'semana_santa', 'hot_sale', 'night_sale'; se quitan
--      'partido_de_colombia' y 'dia_de_la_independencia'; el resto queda
--      igual (incluido 'cyberlunes', que solo cambia de etiqueta visible
--      a "Cyber Monday" en código — el valor almacenado no cambia).
--
-- No incluido a propósito:
--   - campaigns_no_overlap (20260810000000_campaigns.sql) no se toca: el
--     rango exterior de una campaña Night Sale (ver buildNightSaleSchedule)
--     sigue siendo un tstzrange normal, totalmente compatible.
--   - No se agrega ninguna columna nueva: Night Sale reutiliza
--     starts_at/ends_at con una interpretación especial resuelta en
--     aplicación (ver getActiveCampaign en campaigns_service.ts).
-- ============================================================

BEGIN;

ALTER TABLE public.campaigns
  DROP CONSTRAINT campaigns_campaign_type_check;

UPDATE public.campaigns
  SET campaign_type = 'colombia'
  WHERE campaign_type IN ('partido_de_colombia', 'dia_de_la_independencia');

ALTER TABLE public.campaigns
  ADD CONSTRAINT campaigns_campaign_type_check CHECK (campaign_type IN (
    'navidad',
    'ano_nuevo',
    'ano_viejo',
    'reyes_magos',
    'san_valentin',
    'semana_santa',
    'dia_de_la_madre',
    'dia_del_padre',
    'colombia',
    'halloween',
    'hot_sale',
    'black_friday',
    'cyberlunes',
    'night_sale',
    'otro'
  ));

COMMENT ON COLUMN public.campaigns.campaign_type IS 'Tipo predefinido (ver CAMPAIGN_TYPE_OPTIONS en lib/constants/campaign_types.ts). "otro" permite nombre completamente libre en `name`. "colombia" es un tipo genérico para cualquier evento relacionado con Colombia (partido, independencia, 7 de agosto, etc.), sin horario predeterminado. "night_sale" solo está activa de 6:00 PM a 6:00 AM (ver lib/utils/night_sale.ts) — starts_at/ends_at guardan el rango exterior completo, no cada ventana nocturna individual.';

COMMIT;
