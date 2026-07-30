import Link from 'next/link'
import { notFound } from 'next/navigation'
import { ArrowLeft } from 'lucide-react'
import { getTshirt } from '@/lib/services/tshirts_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getPromotions, getPromotionsForTshirt } from '@/lib/services/promotions_service'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
import TshirtForm from '@/components/admin/TshirtForm'
import TshirtImagesManager from '@/components/admin/TshirtImagesManager'
import TshirtVariantsManager from '@/components/admin/TshirtVariantsManager'
import TshirtPromotionsPanel from '@/components/admin/TshirtPromotionsPanel'
import DeleteProductButton from '@/components/admin/DeleteProductButton'
import SeoManageButton from '@/components/admin/SeoManageButton'

export default async function EditarCamisetaPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>
  searchParams: Promise<{ from?: string }>
}) {
  const { id } = await params
  const sp = await searchParams
  const returnTo = sanitizeReturnTo(sp.from)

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
      tshirt.tags.map((tag) => tag.id)
    ),
  ])

  return (
    <div className="max-w-2xl flex flex-col gap-8">
      <div>
        <Link
          href={returnTo}
          className="inline-flex items-center gap-1 text-sm text-gray-500 hover:text-black transition mb-4"
        >
          <ArrowLeft size={14} />
          Volver a la lista
        </Link>
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-semibold">Editar {tshirt.name}</h1>
            <p className="text-xs text-gray-400 font-mono mt-1">{tshirt.reference}</p>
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
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        tshirt={tshirt}
        returnTo={returnTo}
        images={<TshirtImagesManager tshirtId={tshirt.id} images={tshirt.image} />}
      >
        <TshirtVariantsManager tshirtId={tshirt.id} variants={tshirt.tshirt_variants} />
        <TshirtPromotionsPanel
          tshirtId={tshirt.id}
          applied={appliedPromotions}
          availablePromotions={availablePromotions.filter((p) => p.active)}
        />
      </TshirtForm>
    </div>
  )
}
