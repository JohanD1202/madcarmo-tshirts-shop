import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import { countTshirtsOnSale, countActivePromotions } from './promotions_service'

// Totales globales del catálogo y de administración que se muestran en el
// resumen del Dashboard de Admin. Una sola función, un solo Promise.all —
// nunca una consulta por tarjeta. Los conteos usan `head: true` + `count:
// 'exact'` (no traen filas, solo el número). `activePromotions` y `onSale`
// se delegan en promotions_service (misma lógica de vigencia que el resto
// del proyecto).
export type DashboardStats = {
  totalTshirts: number
  totalCaps: number
  totalCombos: number
  // Derivado: totalTshirts + totalCaps + totalCombos. Un "producto" es una
  // camiseta, una gorra o un combo — nunca una variante ni una imagen.
  totalProducts: number
  // `categories` = Colecciones (organizadas por género, pero son su propia
  // tabla). NO son géneros.
  totalCategories: number
  totalTags: number
  // Promociones habilitadas y dentro de su ventana de vigencia AHORA.
  activePromotions: number
  totalCustomers: number
  // Métricas de calidad de catálogo que ya devolvía esta función — se
  // conservan para no romper a otros consumidores.
  withoutImage: number
  withoutDescription: number
  hidden: number
  onSale: number
}

export async function getDashboardStats(): Promise<DashboardStats> {
  const supabase = await createClient()

  const [
    totalTshirtsRes,
    totalCapsRes,
    totalCombosRes,
    totalCategoriesRes,
    totalTagsRes,
    withoutDescriptionRes,
    hiddenRes,
    totalCustomersRes,
    tshirtsWithImagesRes,
    onSale,
    activePromotions,
  ] = await Promise.all([
    supabase.from('tshirt').select('id', { count: 'exact', head: true }),
    supabase.from('cap').select('id', { count: 'exact', head: true }),
    supabase.from('combo').select('id', { count: 'exact', head: true }),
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
    countActivePromotions(),
  ])

  handleError(totalTshirtsRes.error)
  handleError(totalCapsRes.error)
  handleError(totalCombosRes.error)
  handleError(totalCategoriesRes.error)
  handleError(totalTagsRes.error)
  handleError(withoutDescriptionRes.error)
  handleError(hiddenRes.error)
  handleError(totalCustomersRes.error)
  handleError(tshirtsWithImagesRes.error)

  const withoutImage = (tshirtsWithImagesRes.data ?? []).filter(
    (row: { image: unknown[] }) => (row.image?.length ?? 0) === 0
  ).length

  const totalTshirts = totalTshirtsRes.count ?? 0
  const totalCaps = totalCapsRes.count ?? 0
  const totalCombos = totalCombosRes.count ?? 0

  return {
    totalTshirts,
    totalCaps,
    totalCombos,
    totalProducts: totalTshirts + totalCaps + totalCombos,
    totalCategories: totalCategoriesRes.count ?? 0,
    totalTags: totalTagsRes.count ?? 0,
    activePromotions,
    totalCustomers: totalCustomersRes.count ?? 0,
    withoutImage,
    withoutDescription: withoutDescriptionRes.count ?? 0,
    hidden: hiddenRes.count ?? 0,
    onSale,
  }
}
