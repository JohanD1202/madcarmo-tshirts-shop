import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getTshirt } from '@/lib/services/tshirts_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getPromotions, getPromotionsForTshirt } from '@/lib/services/promotions_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import { filterCategoriesByProductType, filterTagsByProductType } from '@/lib/utils/product_type_filter'
import TshirtForm from '@/components/admin/TshirtForm'
import TshirtImagesManager from '@/components/admin/TshirtImagesManager'
import TshirtPromotionsPanel from '@/components/admin/TshirtPromotionsPanel'
import DeleteProductButton from '@/components/admin/DeleteProductButton'
import SeoManageButton from '@/components/admin/SeoManageButton'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'

export default async function EditarCamisetaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string; created?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from)
  // Solo aparece justo después de crear (ver redirect en
  // createTshirtAction) — la referencia mostrada acá viene del registro ya
  // insertado (tshirt.reference), nunca de un valor calculado en el cliente.
  const justCreated = sp.created === '1'

  const [tshirt, categories, genders, tags, tagCategoryIds] = await Promise.all([
    getTshirt(id),
    getCategories(),
    getGenders(),
    getTags(),
    getAllCategoryTagIds(),
  ])

  if (!tshirt) notFound()

  const [availablePromotions, appliedPromotions] = await Promise.all([
    getPromotions(),
    getPromotionsForTshirt(
      tshirt.id,
      tshirt.categories.map((category) => category.id),
      tshirt.tags.map((tag) => tag.id),
      tshirt.genders.map((gender) => gender.id)
    ),
  ])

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
            <p className="font-medium">Camiseta creada correctamente.</p>
            <p className="mt-1">
              <TshirtReferenceBadge reference={tshirt.reference} />
            </p>
          </div>
        )}

        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Editar {tshirt.name}</h1>
            <p className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500 mt-1">
              <TshirtReferenceBadge reference={tshirt.reference} />
              <span>(Identificador generado por el sistema)</span>
            </p>
          </div>
          <div className="flex items-center gap-3">
            <SeoManageButton
              entityType="tshirt"
              entityId={tshirt.id}
              name={tshirt.name}
              slug={tshirt.slug}
              metaTitle={tshirt.meta_title}
              metaDescription={tshirt.meta_description}
              seoAuto={tshirt.seo_auto}
            />
            <DeleteProductButton id={tshirt.id} name={tshirt.name} redirectTo={returnTo} variant="button" />
          </div>
        </div>
      </div>

      <TshirtForm
        mode="edit"
        categories={filterCategoriesByProductType(categories, 'tshirt')}
        genders={genders}
        tags={filterTagsByProductType(tags, 'tshirt')}
        tagCategoryIds={tagCategoryIds}
        tshirt={tshirt}
        returnTo={returnTo}
        images={<TshirtImagesManager tshirtId={tshirt.id} images={tshirt.image} />}
      >
        <TshirtPromotionsPanel
          tshirtId={tshirt.id}
          applied={appliedPromotions}
          availablePromotions={availablePromotions.filter((p) => p.active)}
        />
      </TshirtForm>
    </div>
  )
}
