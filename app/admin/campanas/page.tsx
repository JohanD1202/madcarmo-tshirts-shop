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

  const promotionCountByCampaign: Record<string, number> = {}
  for (const promotion of promotions) {
    if (!promotion.campaign_id) continue
    promotionCountByCampaign[promotion.campaign_id] = (promotionCountByCampaign[promotion.campaign_id] ?? 0) + 1
  }

  const heroMediaByCampaign: Record<string, CampaignHeroMedia[]> = {}
  for (const media of heroMedia) {
    heroMediaByCampaign[media.campaign_id] = [...(heroMediaByCampaign[media.campaign_id] ?? []), media]
  }

  return (
    <CampaignList
      campaigns={campaigns}
      promotionCountByCampaign={promotionCountByCampaign}
      heroMediaByCampaign={heroMediaByCampaign}
    />
  )
}
