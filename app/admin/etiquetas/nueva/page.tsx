import { getCategories } from '@/lib/services/categories_service'
import TagForm from '@/components/admin/TagForm'

export default async function NuevaEtiquetaPage() {
  const categories = await getCategories()

  return (
    <div className="max-w-xl">
      <h1 className="text-2xl font-semibold mb-8">Nueva etiqueta</h1>
      <TagForm mode="create" categories={categories} />
    </div>
  )
}
