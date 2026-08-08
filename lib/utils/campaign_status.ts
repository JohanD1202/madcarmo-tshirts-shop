import { CAMPAIGN_TYPE_LABELS } from '@/lib/constants/campaign_types'
import type { Campaign } from '@/types/database'

// Funciones puras, sin dependencia de lib/supabase/server (que usa
// next/headers) — así pueden importarse tanto desde código de servidor
// (campaigns_service.ts) como desde componentes cliente (CampaignList.tsx)
// sin arrastrar código server-only al bundle del cliente.

export type CampaignStatus = 'scheduled' | 'active' | 'ended'

// Estado derivado de starts_at/ends_at, nunca almacenado — el admin no
// "activa" campañas a mano, igual que isPromotionInEffect() para
// promociones (ver lib/services/promotions_service.ts).
export function getCampaignStatus(campaign: Pick<Campaign, 'starts_at' | 'ends_at'>, now = new Date()): CampaignStatus {
  if (now < new Date(campaign.starts_at)) return 'scheduled'
  if (now > new Date(campaign.ends_at)) return 'ended'
  return 'active'
}

// Texto mínimo para el Home mientras la campaña está activa: usa
// home_message si el admin lo definió; si no, la etiqueta del tipo, o el
// nombre libre de la campaña cuando el tipo es "otro" (no tiene etiqueta fija).
export function getCampaignHomeMessage(campaign: Campaign): string {
  const custom = campaign.home_message?.trim()
  if (custom) return custom
  if (campaign.campaign_type === 'otro') return campaign.name
  return CAMPAIGN_TYPE_LABELS[campaign.campaign_type]
}
