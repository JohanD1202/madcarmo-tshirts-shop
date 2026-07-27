import { getPromotions, getPromotionTargets } from '@/lib/services/promotions_service'
import { getCategories } from '@/lib/services/categories_service'
import { getTshirtsLite } from '@/lib/services/tshirts_service'
import PromotionList from '@/components/admin/PromotionList'

export default async function AdminPromocionesPage() {
  const [promotions, categories, tshirts] = await Promise.all([
    getPromotions(),
    getCategories(),
    getTshirtsLite(),
  ])

  const targetsEntries = await Promise.all(
    promotions.map(async (promotion) => [promotion.id, await getPromotionTargets(promotion.id)] as const)
  )
  const targetsByPromotion = Object.fromEntries(targetsEntries)

  return (
    <PromotionList
      promotions={promotions}
      targetsByPromotion={targetsByPromotion}
      categories={categories}
      tshirts={tshirts}
    />
  )
}
