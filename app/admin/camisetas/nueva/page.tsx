import { getCategories } from '@/lib/services/categories_service'
import { getGenders } from '@/lib/services/genders_service'
import { getTags } from '@/lib/services/tags_service'
import TshirtForm from '@/components/admin/TshirtForm'

export default async function NuevaCamisetaPage() {
  const [categories, genders, tags] = await Promise.all([getCategories(), getGenders(), getTags()])

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold mb-8">Nueva camiseta</h1>
      <TshirtForm mode="create" categories={categories} genders={genders} tags={tags} />
    </div>
  )
}
