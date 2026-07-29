import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags } from '@/lib/services/tags_service'
import { getPromotions } from '@/lib/services/promotions_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import TshirtForm from '@/components/admin/TshirtForm'

export default async function NuevaCamisetaPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from)

  const [categories, genders, tags, promotions] = await Promise.all([
    getCategories(),
    getGenders(),
    getTags(),
    getPromotions(),
  ])

  return (
    <div className="max-w-2xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-black transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-8">Nueva camiseta</h1>
      <TshirtForm
        mode="create"
        categories={categories}
        genders={genders}
        tags={tags}
        promotions={promotions.filter((p) => p.active)}
        returnTo={returnTo}
      />
    </div>
  )
}
