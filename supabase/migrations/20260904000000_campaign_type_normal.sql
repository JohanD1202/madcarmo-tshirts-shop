-- ============================================================
-- Catálogo de campañas — renombra "otro" a "normal"
-- ============================================================
-- Contexto:
--   "Otro" pasa a llamarse "Normal": representa la apariencia habitual de
--   Madcarmo (sin decoración especial, ver CAMPAIGN_TYPE_DECORATION en
--   lib/constants/campaign_theme.ts) y permite que la tienda vuelva a su
--   estado base cuando no hay una campaña temática activa. El
--   comportamiento es exactamente el mismo que tenía "otro" (nombre y
--   fechas completamente libres, sin horario predeterminado, sin
--   decoración) — este cambio es solo de nomenclatura, no de lógica.
--
-- Diseño: mismo patrón que 20260814000000_campaign_types_schedule_update.sql
--   y 20260817000000_campaign_type_summer.sql:
--   1. Se migran las filas existentes de 'otro' a 'normal' ANTES de recrear
--      el CHECK — así ninguna campaña ya creada queda con un valor
--      inválido ni se rompe.
--   2. Se recrea el CHECK con 'normal' en vez de 'otro' (resto de la lista
--      intacto).
-- ============================================================

BEGIN;

ALTER TABLE public.campaigns
  DROP CONSTRAINT campaigns_campaign_type_check;

UPDATE public.campaigns
  SET campaign_type = 'normal'
  WHERE campaign_type = 'otro';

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
    'normal'
  ));

COMMENT ON COLUMN public.campaigns.campaign_type IS 'Tipo predefinido (ver CAMPAIGN_TYPE_OPTIONS en lib/constants/campaign_types.ts). "normal" permite nombre completamente libre en `name` y representa la apariencia habitual de la tienda sin campaña especial (antes llamado "otro"). "colombia" es un tipo genérico para cualquier evento relacionado con Colombia (partido, independencia, 7 de agosto, etc.), sin horario predeterminado. "night_sale" solo está activa de 6:00 PM a 6:00 AM (ver lib/utils/night_sale.ts) — starts_at/ends_at guardan el rango exterior completo, no cada ventana nocturna individual. "summer" tiene horario predeterminado 2026 (1 jun - 1 sep, ver CAMPAIGN_DEFAULT_SCHEDULES).';

COMMIT;
