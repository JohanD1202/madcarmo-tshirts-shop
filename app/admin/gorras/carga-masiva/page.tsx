import Link from 'next/link'
import { ArrowLeft } from 'lucide-react'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { filterCategoriesByProductType, filterTagsByProductType } from '@/lib/utils/product_type_filter'
import BulkCapForm from '@/components/admin/BulkCapForm'

// "Carga Masiva" de gorras — mismo rol que CargaMasivaCamisetasPage: comparte
// sus mismos servicios de datos (getCategories/getGenders/getTags/
// getAllCategoryTagIds), filtrando colecciones/etiquetas a las que aplican a
// Gorras (filterCategoriesByProductType/filterTagsByProductType, mismo
// criterio que /admin/gorras/nueva).
export default async function CargaMasivaGorrasPage({
  searchParams,
}: {
  searchParams: Promise<{ from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/gorras')

  const [categories, genders, tags, tagCategoryIds] = await Promise.all([
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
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
      <h1 className="text-2xl font-semibold mb-2">Carga masiva de gorras</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-8">
        Crea hasta 30 gorras a la vez a partir de sus imágenes principales. Nombre, descripción e imágenes se editan
        por gorra; precio, género, color, colección y etiquetas se comparten entre todas salvo que asignes un valor
        individual desde los botones de cada tarjeta.
      </p>
      <BulkCapForm
        categories={filterCategoriesByProductType(categories, 'cap')}
        genders={genders}
        tags={filterTagsByProductType(tags, 'cap')}
        tagCategoryIds={tagCategoryIds}
        returnTo={returnTo}
      />
    </div>
  )
}
