import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getCap } from '@/lib/services/caps_service'
import { getGenders } from '@/lib/services/genders_service'
import { getCategories } from '@/lib/services/categories_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getVariantStockMap } from '@/lib/services/stock_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { filterCategoriesByProductType, filterTagsByProductType } from '@/lib/utils/product_type_filter'
import CapForm from '@/components/admin/CapForm'
import CapImagesManager from '@/components/admin/CapImagesManager'
import DeleteProductButton from '@/components/admin/DeleteProductButton'
import SeoManageButton from '@/components/admin/SeoManageButton'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import { deleteCapAction } from '@/lib/actions/admin_caps_actions'

export default async function EditarGorraPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/gorras')

  const [cap, genders, categories, tags, tagCategoryIds] = await Promise.all([
    getCap(id),
    getGenders(),
    getCategories(),
    getTags(),
    getAllCategoryTagIds(),
  ])

  if (!cap) notFound()

  // Una gorra siempre tiene exactamente una variante (talla 'U') — se lee
  // su inventario actual de la misma vista que usa /admin/stock (ver
  // getVariantStockMap). null = todavía no gestionada; CapForm arranca el
  // input vacío en ese caso, nunca en 0.
  const variantStockMap = await getVariantStockMap('cap', [cap.cap_variants[0].id])
  const initialStock = variantStockMap.get(cap.cap_variants[0].id) ?? null

  return (
    <div className="max-w-2xl flex flex-col gap-8">
      <div>
        <Link
          href={returnTo}
          className="inline-flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition mb-4"
        >
          <ArrowLeft size={14} />
          Volver a la lista
        </Link>

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Editar {cap.name}</h1>
            <p className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500 mt-1">
              <TshirtReferenceBadge reference={cap.reference} />
              <span>(Identificador generado por el sistema)</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <SeoManageButton
              entityType="cap"
              entityId={cap.id}
              name={cap.name}
              slug={cap.slug}
              metaTitle={cap.meta_title}
              metaDescription={cap.meta_description}
              seoAuto={cap.seo_auto}
            />
            <DeleteProductButton
              id={cap.id}
              name={cap.name}
              redirectTo={returnTo}
              variant="button"
              entityLabel="gorra"
              deleteAction={deleteCapAction}
            />
          </div>
        </div>
      </div>

      <CapForm
        mode="edit"
        genders={genders}
        categories={filterCategoriesByProductType(categories, 'cap')}
        tags={filterTagsByProductType(tags, 'cap')}
        tagCategoryIds={tagCategoryIds}
        cap={cap}
        initialStock={initialStock}
        returnTo={returnTo}
        images={<CapImagesManager capId={cap.id} images={cap.cap_images} />}
      />
    </div>
  )
}
