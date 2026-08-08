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

// Texto que acompaña al contador en el Header (ver CampaignCountdownBar.tsx):
// usa countdown_text si el admin lo definió; si no, el nombre de la campaña
// — nunca la etiqueta del tipo (a diferencia del extinto getCampaignHomeMessage).
export function getCampaignCountdownText(campaign: Campaign): string {
  const custom = campaign.countdown_text?.trim()
  return custom || campaign.name
}
