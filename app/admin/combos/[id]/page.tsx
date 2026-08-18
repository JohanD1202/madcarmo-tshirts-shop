import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getCombo } from '@/lib/services/combos_service'
import { getGenders } from '@/lib/services/genders_service'
import { getCategories } from '@/lib/services/categories_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getPromotions, getPromotionsForCombo } from '@/lib/services/promotions_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { filterCategoriesByProductType, filterTagsByProductType } from '@/lib/utils/product_type_filter'
import ComboForm from '@/components/admin/ComboForm'
import ComboImagesManager from '@/components/admin/ComboImagesManager'
import ComboPromotionsPanel from '@/components/admin/ComboPromotionsPanel'
import DeleteProductButton from '@/components/admin/DeleteProductButton'
import SeoManageButton from '@/components/admin/SeoManageButton'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'
import { deleteComboAction } from '@/lib/actions/admin_combos_actions'

export default async function EditarComboPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string; created?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from, '/admin/combos')
  const justCreated = sp.created === '1'

  const [combo, genders, categories, tags, tagCategoryIds, promotions, appliedPromotions] = await Promise.all([
    getCombo(id),
    getGenders(),
    getCategories(),
    getTags(),
    getAllCategoryTagIds(),
    getPromotions(),
    getPromotionsForCombo(id),
  ])

  if (!combo) notFound()

  const availablePromotions = promotions.filter((p) => !appliedPromotions.some((applied) => applied.id === p.id))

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

        {justCreated && (
          <div className="bg-green-50 dark:bg-green-950/40 text-green-700 dark:text-green-400 rounded-lg p-4 text-sm mb-4">
            <p className="font-medium">Combo creado correctamente.</p>
            <p className="mt-1">
              <TshirtReferenceBadge reference={combo.reference} />
            </p>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Editar {combo.name}</h1>
            <p className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500 mt-1">
              <TshirtReferenceBadge reference={combo.reference} />
              <span>(Identificador generado por el sistema)</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <SeoManageButton
              entityType="combo"
              entityId={combo.id}
              name={combo.name}
              slug={combo.slug}
              metaTitle={combo.meta_title}
              metaDescription={combo.meta_description}
              seoAuto={combo.seo_auto}
            />
            <DeleteProductButton
              id={combo.id}
              name={combo.name}
              redirectTo={returnTo}
              variant="button"
              entityLabel="combo"
              deleteAction={deleteComboAction}
            />
          </div>
        </div>
      </div>

      <ComboForm
        mode="edit"
        genders={genders}
        categories={filterCategoriesByProductType(categories, 'combo')}
        tags={filterTagsByProductType(tags, 'combo')}
        tagCategoryIds={tagCategoryIds}
        combo={combo}
        returnTo={returnTo}
        images={<ComboImagesManager comboId={combo.id} images={combo.combo_images} />}
      />

      <ComboPromotionsPanel comboId={combo.id} applied={appliedPromotions} availablePromotions={availablePromotions} />
    </div>
  )
}
