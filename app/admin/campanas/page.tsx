import { getCampaigns } from '@/lib/services/campaigns_service'
import { getPromotions } from '@/lib/services/promotions_service'
import CampaignList from '@/components/admin/CampaignList'

export default async function AdminCampanasPage() {
  const [campaigns, promotions] = await Promise.all([
    getCampaigns(),
    getPromotions(),
  ])

  const promotionCountByCampaign: Record<string, number> = {}
  for (const promotion of promotions) {
    if (!promotion.campaign_id) continue
    promotionCountByCampaign[promotion.campaign_id] = (promotionCountByCampaign[promotion.campaign_id] ?? 0) + 1
  }

  return <CampaignList campaigns={campaigns} promotionCountByCampaign={promotionCountByCampaign} />
}
