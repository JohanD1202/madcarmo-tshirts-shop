import { getCategories } from '@/lib/services/categories_service'
import TshirtForm from '@/components/admin/TshirtForm'

export default async function NuevaCamisetaPage() {
  const categories = await getCategories()

  return (
    <div className="max-w-2xl">
      <h1 className="text-2xl font-semibold mb-8">Nueva camiseta</h1>
      <TshirtForm mode="create" categories={categories} />
    </div>
  )
}
