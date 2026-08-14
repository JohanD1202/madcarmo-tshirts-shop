import { getCampaigns } from '@/lib/services/campaigns_service'
import { getPromotions } from '@/lib/services/promotions_service'
import { getAllCampaignHeroMedia } from '@/lib/services/campaign_hero_media_service'
import CampaignList from '@/components/admin/CampaignList'
import type { CampaignHeroMedia } from '@/types/database'

export default async function AdminCampanasPage() {
  const [campaigns, promotions, heroMedia] = await Promise.all([
    getCampaigns(),
    getPromotions(),
    getAllCampaignHeroMedia(),
  ])

  const promotionNamesByCampaign: Record<string, string[]> = {}
  for (const promotion of promotions) {
    if (!promotion.campaign_id) continue
    promotionNamesByCampaign[promotion.campaign_id] = [...(promotionNamesByCampaign[promotion.campaign_id] ?? []), promotion.name]
  }

  const heroMediaByCampaign: Record<string, CampaignHeroMedia[]> = {}
  for (const media of heroMedia) {
    heroMediaByCampaign[media.campaign_id] = [...(heroMediaByCampaign[media.campaign_id] ?? []), media]
  }

  return (
    <CampaignList
      campaigns={campaigns}
      promotionNamesByCampaign={promotionNamesByCampaign}
      heroMediaByCampaign={heroMediaByCampaign}
    />
  )
}
