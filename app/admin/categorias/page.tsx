import { getCategoriesWithCounts } from '@/lib/services/categories_service'
import CategoryList from '@/components/admin/CategoryList'

export default async function AdminCategoriasPage() {
  const categories = await getCategoriesWithCounts()

  return <CategoryList categories={categories} />
}
