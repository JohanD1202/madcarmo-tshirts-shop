-- ============================================================
-- Migration: promotions — persistir "Usar el horario de la campaña"
-- ============================================================
-- Contexto:
--   PromotionForm.tsx ya tenía un checkbox "Usar el horario de la
--   campaña" que autocompletaba starts_at/ends_at a partir de la campaña
--   elegida, pero esa elección solo vivía como estado temporal del
--   formulario — nunca se guardaba. Si después se editaban las fechas de
--   la campaña, no había forma de saber qué promociones debían
--   re-sincronizarse y cuáles conservaban fechas propias a propósito.
--
--   Revisé el esquema actual de `promotions` (ver 20260726150000_checkout_
--   database_refactor.sql y 20260810000000_campaigns.sql): no existe
--   ninguna columna que ya cumpla este propósito, así que se agrega una
--   nueva, sin duplicar nada existente.
--
-- Alcance:
--   1. `use_campaign_schedule`: BOOLEAN NOT NULL DEFAULT FALSE. Vive en la
--      promoción (no en la campaña) porque es una preferencia por
--      promoción: dos promociones de la misma campaña pueden decidir cada
--      una si se sincroniza o no (ver TshirtPromotionsPanel/PromotionForm).
--      DEFAULT FALSE conserva el comportamiento actual de todas las
--      promociones existentes (fechas totalmente independientes).
--
-- No incluido a propósito:
--   - No se añade ningún CHECK que obligue campaign_id IS NOT NULL cuando
--     use_campaign_schedule = TRUE: promotions.campaign_id tiene
--     ON DELETE SET NULL, y un CHECK así rompería el borrado de una
--     campaña que tuviera promociones sincronizadas (la actualización de
--     FK a NULL que dispara el borrado tendría que cumplir el CHECK en el
--     mismo UPDATE). En su lugar, la capa de servicio
--     (campaigns_service.deleteCampaign) apaga este flag para las
--     promociones de la campaña ANTES de borrarla — ver
--     lib/services/promotions_service.ts (clearCampaignScheduleForCampaign).
-- ============================================================

BEGIN;

ALTER TABLE public.promotions
  ADD COLUMN use_campaign_schedule BOOLEAN NOT NULL DEFAULT FALSE;

COMMENT ON COLUMN public.promotions.use_campaign_schedule IS 'Si es TRUE, starts_at/ends_at de esta promoción se mantienen sincronizados con los de su campaña (campaign_id) cada vez que esta se edita — ver syncPromotionsToCampaignSchedule en promotions_service.ts. Si la promoción no tiene campaña, este flag no tiene efecto.';

COMMIT;
