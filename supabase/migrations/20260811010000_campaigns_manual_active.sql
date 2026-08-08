-- ============================================================
-- Migration: campaigns — estado manual Activa/Inactiva
-- ============================================================
-- Contexto:
--   20260810000000_campaigns.sql derivó a propósito el estado de una
--   campaña (programada/activa/finalizada) SOLO de starts_at/ends_at, para
--   que el admin nunca tuviera que "activar" nada a mano — ver
--   getCampaignStatus en lib/utils/campaign_status.ts. El panel de admin
--   ahora necesita, además, poder apagar manualmente una campaña que sigue
--   dentro de su rango de fechas (ej. pausarla sin borrarla ni tener que
--   editar sus fechas), igual que ya existe para promociones
--   (promotions.active, ver 20260726150000_checkout_database_refactor.sql).
--
-- Alcance:
--   1. `is_active`: BOOLEAN NOT NULL DEFAULT TRUE. Es un flag manual
--      ADICIONAL a las fechas, nunca un reemplazo: getCampaignStatus()
--      sigue siendo puramente derivado de starts_at/ends_at (para mostrar
--      "Programada"/"Activa"/"Finalizada"). "Campaña vigente para el Home"
--      pasa a exigir AMBAS cosas: dentro de rango de fechas Y is_active =
--      TRUE (ver getActiveCampaign en lib/services/campaigns_service.ts).
--      DEFAULT TRUE conserva el comportamiento actual de todas las
--      campañas existentes (se seguían considerando vigentes con solo
--      estar en rango de fechas).
--   2. El EXCLUDE USING gist `campaigns_no_overlap` (20260810000000) NO se
--      toca: sigue evaluando solapamiento de fechas sin importar
--      is_active, así que nunca es posible crear una segunda campaña cuyo
--      rango se solape con una ya existente, esté o no activa
--      manualmente. Esto es intencional: apagar una campaña no libera su
--      rango de fechas para otra campaña distinta.
--
-- No incluido a propósito:
--   - No se relaja ni se sustituye campaigns_no_overlap: is_active es un
--     interruptor manual sobre una campaña ya programada, no una forma de
--     sortear la regla de "una campaña por rango de fechas".
-- ============================================================

BEGIN;

ALTER TABLE public.campaigns
  ADD COLUMN is_active BOOLEAN NOT NULL DEFAULT TRUE;

COMMENT ON COLUMN public.campaigns.is_active IS 'Interruptor manual del admin (igual que promotions.active). NO reemplaza starts_at/ends_at: una campaña vigente para el Home exige estar en rango de fechas Y is_active = TRUE (ver getActiveCampaign). El constraint campaigns_no_overlap sigue evaluando solo fechas, sin importar este flag.';

COMMIT;
