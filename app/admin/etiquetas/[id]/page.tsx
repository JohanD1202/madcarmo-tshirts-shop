import { notFound } from 'next/navigation'
import { getTag, countTshirtsForTag, countCapsForTag, getCategoryIdsForTag } from '@/lib/services/tags_service'
import { getCategories } from '@/lib/services/categories_service'
import TagForm from '@/components/admin/TagForm'
import DeleteTagButton from '@/components/admin/DeleteTagButton'

export default async function EditarEtiquetaPage({
  params,
}: {
  params: Promise<{ id: string }>
}) {
  const { id } = await params

  const tag = await getTag(id)
  if (!tag) notFound()

  const [tshirtCount, capCount, categories, initialCategoryIds] = await Promise.all([
    countTshirtsForTag(tag.id),
    countCapsForTag(tag.id),
    getCategories(),
    getCategoryIdsForTag(tag.id),
  ])

  return (
    <div className="max-w-xl flex flex-col gap-8">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Editar {tag.name}</h1>
        <DeleteTagButton id={tag.id} name={tag.name} tshirtCount={tshirtCount} capCount={capCount} redirectTo="/admin/etiquetas" />
      </div>

      <TagForm mode="edit" tag={tag} categories={categories} initialCategoryIds={initialCategoryIds} />
    </div>
  )
}
