import { getPromotions, getPromotionTargetsForPromotions } from '@/lib/services/promotions_service'
import { getCategories } from '@/lib/services/categories_service'
import { getTags } from '@/lib/services/tags_service'
import { getTshirtsLite } from '@/lib/services/tshirts_service'
import { getCombosLite } from '@/lib/services/combos_service'
import { getCampaigns } from '@/lib/services/campaigns_service'
import { getGenders } from '@/lib/services/genders_service'
import { getNewsletterDiscountPercentage } from '@/lib/services/newsletter_settings_service'
import { listDiscountCodes } from '@/lib/services/admin_discount_codes_service'
import PromotionList from '@/components/admin/PromotionList'

export default async function AdminPromocionesPage() {
  const [promotions, categories, tags, tshirts, combos, campaigns, genders, newsletterDiscountPercentage, discountCodes] = await Promise.all([
    getPromotions(),
    getCategories(),
    getTags(),
    getTshirtsLite(),
    getCombosLite(),
    getCampaigns(),
    getGenders(),
    getNewsletterDiscountPercentage(),
    listDiscountCodes(),
  ])

  const targetsByPromotionMap = await getPromotionTargetsForPromotions(promotions.map((promotion) => promotion.id))
  const targetsByPromotion = Object.fromEntries(targetsByPromotionMap)

  return (
    <PromotionList
      promotions={promotions}
      targetsByPromotion={targetsByPromotion}
      categories={categories}
      tags={tags}
      tshirts={tshirts}
      combos={combos}
      genders={genders}
      campaigns={campaigns}
      newsletterDiscountPercentage={newsletterDiscountPercentage}
      discountCodes={discountCodes}
    />
  )
}
