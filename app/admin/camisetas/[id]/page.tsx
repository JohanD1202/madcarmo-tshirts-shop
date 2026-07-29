import { notFound } from 'next/navigation'
import { getTshirt } from '@/lib/services/tshirts_service'
import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags } from '@/lib/services/tags_service'
import { getPromotions, getPromotionsForTshirt } from '@/lib/services/promotions_service'
import TshirtForm from '@/components/admin/TshirtForm'
import ImageManager from '@/components/admin/ImageManager'
import VariantManager from '@/components/admin/VariantManager'
import TshirtPromotionsPanel from '@/components/admin/TshirtPromotionsPanel'
import DeleteProductButton from '@/components/admin/DeleteProductButton'
import SeoManageButton from '@/components/admin/SeoManageButton'

export default async function EditarCamisetaPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const [tshirt, categories, genders, tags] = await Promise.all([getTshirt(id), getCategories(), getGenders(), getTags()])

  if (!tshirt) notFound()

  const [availablePromotions, appliedPromotions] = await Promise.all([
    getPromotions(),
    getPromotionsForTshirt(tshirt.id, tshirt.categories.map((category) => category.id)),
  ])

  return (
    <div className="max-w-2xl flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Editar {tshirt.name}</h1>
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
          <DeleteProductButton id={tshirt.id} name={tshirt.name} redirectTo="/admin/camisetas" variant="button" />
        </div>
      </div>

      <TshirtForm mode="edit" categories={categories} genders={genders} tags={tags} tshirt={tshirt} />
      <ImageManager tshirtId={tshirt.id} images={tshirt.image} />
      <VariantManager tshirtId={tshirt.id} variants={tshirt.tshirt_variants} />
      <TshirtPromotionsPanel
        tshirtId={tshirt.id}
        applied={appliedPromotions}
        availablePromotions={availablePromotions.filter((p) => p.active)}
      />
    </div>
  )
}
