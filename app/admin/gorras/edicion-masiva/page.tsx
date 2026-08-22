import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getCap } from '@/lib/services/caps_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getVariantStockMap } from '@/lib/services/stock_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { filterCategoriesByProductType, filterTagsByProductType } from '@/lib/utils/product_type_filter'
import BulkEditCapForm from '@/components/admin/BulkEditCapForm'
import type { Cap } from '@/types/database'

// "Edición Masiva" de gorras — mismo rol que EdicionMasivaCamisetasPage:
// pantalla nueva, distinta de Carga Masiva, solo para editar gorras ya
// existentes seleccionadas desde el Dashboard. Comparte los mismos servicios
// de datos que carga-masiva/nueva/[id] (getCategories/getGenders/getTags/
// getAllCategoryTagIds), filtrados a Gorras.
export default async function EdicionMasivaGorrasPage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string; from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/gorras')
  const ids = Array.from(new Set((sp.ids ?? '').split(',').map((id) => id.trim()).filter(Boolean)))

  if (ids.length === 0) notFound()

  const [capResults, categories, genders, tags, tagCategoryIds] = await Promise.all([
    Promise.all(ids.map((id) => getCap(id))),
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
  ])

  const caps = capResults.filter((cap): cap is Cap => cap !== null)
  if (caps.length === 0) notFound()

  // Inventario ACTUAL de cada gorra seleccionada (una sola variante cada
  // una) — misma vista que usa /admin/stock (ver getVariantStockMap),
  // reindexado por capId (no por variantId) para que BulkEditCapForm no
  // necesite conocer el id de la variante.
  const variantStockMap = await getVariantStockMap(
    'cap',
    caps.map((cap) => cap.cap_variants[0].id)
  )
  const capStock: Record<string, string> = {}
  for (const cap of caps) {
    const onHand = variantStockMap.get(cap.cap_variants[0].id)
    if (onHand !== undefined && onHand !== null) capStock[cap.id] = String(onHand)
  }

  return (
    <div className="max-w-4xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-2">Edición masiva de gorras</h1>
      <p className="text-sm text-gray-500 dark:text-gray-400 mb-8">
        Editando {caps.length} gorra{caps.length === 1 ? '' : 's'}. Nombre, descripción e imágenes se editan por
        gorra; el resto de los campos puede aplicarse a todas desde la configuración global.
      </p>
      <BulkEditCapForm
        caps={caps}
        categories={filterCategoriesByProductType(categories, 'cap')}
        genders={genders}
        tags={filterTagsByProductType(tags, 'cap')}
        tagCategoryIds={tagCategoryIds}
        capStock={capStock}
        returnTo={returnTo}
      />
    </div>
  )
}
