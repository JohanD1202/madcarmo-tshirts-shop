import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getPromotions } from '@/lib/services/promotions_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { filterCategoriesByProductType, filterTagsByProductType } from '@/lib/utils/product_type_filter'
import TshirtForm from '@/components/admin/TshirtForm'

export default async function NuevaCamisetaPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from)

  const [categories, genders, tags, tagCategoryIds, promotions] = await Promise.all([
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
    getPromotions(),
  ])

  return (
    <div className="max-w-2xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-8">Nueva camiseta</h1>
      <TshirtForm
        mode="create"
        categories={filterCategoriesByProductType(categories, 'tshirt')}
        genders={genders}
        tags={filterTagsByProductType(tags, 'tshirt')}
        tagCategoryIds={tagCategoryIds}
        availablePromotions={promotions.filter((p) => p.active)}
        returnTo={returnTo}
      />
    </div>
  )
}
