import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import { countTshirtsOnSale } from './promotions_service'

export type DashboardStats = {
  totalTshirts: number
  totalCategories: number
  totalTags: number
  withoutImage: number
  withoutDescription: number
  hidden: number
  onSale: number
  totalCustomers: number
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const supabase = await createClient()

  const [
    totalTshirtsRes,
    totalCategoriesRes,
    totalTagsRes,
    withoutDescriptionRes,
    hiddenRes,
    totalCustomersRes,
    tshirtsWithImagesRes,
    onSale,
  ] = await Promise.all([
    supabase.from('tshirt').select('id', { count: 'exact', head: true }),
    supabase.from('categories').select('id', { count: 'exact', head: true }),
    supabase.from('tags').select('id', { count: 'exact', head: true }),
    supabase.from('tshirt').select('id', { count: 'exact', head: true }).or('description.is.null,description.eq.'),
    supabase.from('tshirt').select('id', { count: 'exact', head: true }).eq('is_visible', false),
    supabase.from('profiles').select('id', { count: 'exact', head: true }).eq('role', 'customer'),
    // "Sin imagen" no es filtrable en una sola query PostgREST (es un
    // anti-join: camisetas SIN ninguna fila relacionada en `image`). El
    // catálogo objetivo (100+ camisetas) es chico para Postgres, así que se
    // resuelve trayendo solo id + imágenes embebidas y contando en JS.
    supabase.from('tshirt').select('id, image(id)'),
    countTshirtsOnSale(),
  ])

  handleError(totalTshirtsRes.error)
  handleError(totalCategoriesRes.error)
  handleError(totalTagsRes.error)
  handleError(withoutDescriptionRes.error)
  handleError(hiddenRes.error)
  handleError(totalCustomersRes.error)
  handleError(tshirtsWithImagesRes.error)

  const withoutImage = (tshirtsWithImagesRes.data ?? []).filter(
    (row: { image: unknown[] }) => (row.image?.length ?? 0) === 0
  ).length

  return {
    totalTshirts: totalTshirtsRes.count ?? 0,
    totalCategories: totalCategoriesRes.count ?? 0,
    totalTags: totalTagsRes.count ?? 0,
    withoutImage,
    withoutDescription: withoutDescriptionRes.count ?? 0,
    hidden: hiddenRes.count ?? 0,
    onSale,
    totalCustomers: totalCustomersRes.count ?? 0,
  }
}
