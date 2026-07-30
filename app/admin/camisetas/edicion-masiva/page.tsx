import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getTshirt } from '@/lib/services/tshirts_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getPromotions } from '@/lib/services/promotions_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import BulkEditForm from '@/components/admin/BulkEditForm'
import type { Tshirt } from '@/types/database'

// "Edición Masiva": pantalla nueva, distinta de Carga Masiva
// (/admin/camisetas/carga-masiva) — solo para editar/eliminar camisetas ya
// existentes seleccionadas desde el Dashboard (ver BulkTshirtActionsBar en
// TshirtList.tsx). Comparte los mismos servicios de datos que
// nueva/[id]/carga-masiva (getCategories/getGenders/getTags/
// getAllCategoryTagIds/getPromotions) y trae cada camiseta seleccionada con
// getTshirt, el mismo usado por /admin/camisetas/[id].
export default async function EdicionMasivaCamisetasPage({
  searchParams,
}: {
  searchParams: Promise<{ ids?: string; from?: string }>
}) {
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from)
  const ids = Array.from(new Set((sp.ids ?? '').split(',').map((id) => id.trim()).filter(Boolean)))

  if (ids.length === 0) notFound()

  const [tshirtResults, categories, genders, tags, tagCategoryIds, promotions] = await Promise.all([
    Promise.all(ids.map((id) => getTshirt(id))),
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
    getPromotions(),
  ])

  const tshirts = tshirtResults.filter((tshirt): tshirt is Tshirt => tshirt !== null)
  if (tshirts.length === 0) notFound()

  return (
    <div className="max-w-4xl">
      <Link
        href={returnTo}
        className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-black transition mb-4"
      >
        <ArrowLeft size={14} />
        Volver a la lista
      </Link>
      <h1 className="text-2xl font-semibold mb-2">Edición masiva de camisetas</h1>
      <p className="text-sm text-gray-500 mb-8">
        Editando {tshirts.length} camiseta{tshirts.length === 1 ? '' : 's'}. Nombre, descripción e imágenes se editan
        por camiseta; el resto de los campos puede aplicarse a todas desde la configuración global.
      </p>
      <BulkEditForm
        tshirts={tshirts}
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
