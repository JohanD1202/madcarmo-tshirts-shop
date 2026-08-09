import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getPromotions } from '@/lib/services/promotions_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import BulkTshirtForm from '@/components/admin/BulkTshirtForm'

// "Carga Masiva": convive con el CRUD individual (/admin/camisetas/nueva,
// /admin/camisetas/[id]) sin reemplazarlo — comparte sus mismos servicios de
// datos (getCategories/getGenders/getTags/getAllCategoryTagIds/getPromotions)
// y componentes de formulario, ver BulkTshirtForm.
export default async function CargaMasivaCamisetasPage({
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
    <div className="max-w-4xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-2">Carga masiva de camisetas</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-8">
        Crea hasta 30 camisetas a la vez a partir de sus imágenes principales. Nombre, descripción e imágenes se
        editan por camiseta; precio, colección, género, etiquetas, variantes y promoción se comparten entre todas
        salvo que asignes un valor individual desde los botones de cada tarjeta.
      </p>
      <BulkTshirtForm
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        availablePromotions={promotions.filter((promotion) => promotion.active)}
        returnTo={returnTo}
      />
    </div>
  )
}
