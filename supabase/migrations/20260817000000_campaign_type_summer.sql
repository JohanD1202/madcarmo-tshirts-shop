-- ============================================================
-- Catálogo de campañas — agrega el tipo "summer"
-- ============================================================
-- Contexto:
--   Nuevo tipo de campaña predefinido "Summer" (ver
--   lib/constants/campaign_types.ts), con horario predeterminado 2026
--   (1 jun 00:00 - 1 sep 00:00, ver
--   lib/constants/campaign_default_schedules.ts) y decoración propia
--   (imagen #2 junto al buscador, ver lib/constants/campaign_theme.ts:
--   public/images/summer/beach.png). Sin migración de datos: es un tipo
--   nuevo, no hay filas existentes que reclasificar.
--
-- Diseño: mismo patrón que 20260814000000_campaign_types_schedule_update.sql
--   (DROP + ADD del CHECK con la lista completa, ya que un CHECK inline no
--   se puede alterar con ALTER TABLE ... ADD VALUE como un enum de Postgres).
-- ============================================================

BEGIN;

ALTER TABLE public.campaigns
  DROP CONSTRAINT campaigns_campaign_type_check;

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
    'summer',
    'otro'
  ));

COMMENT ON COLUMN public.campaigns.campaign_type IS 'Tipo predefinido (ver CAMPAIGN_TYPE_OPTIONS en lib/constants/campaign_types.ts). "otro" permite nombre completamente libre en `name`. "colombia" es un tipo genérico para cualquier evento relacionado con Colombia (partido, independencia, 7 de agosto, etc.), sin horario predeterminado. "night_sale" solo está activa de 6:00 PM a 6:00 AM (ver lib/utils/night_sale.ts) — starts_at/ends_at guardan el rango exterior completo, no cada ventana nocturna individual. "summer" tiene horario predeterminado 2026 (1 jun - 1 sep, ver CAMPAIGN_DEFAULT_SCHEDULES).';

COMMIT;
