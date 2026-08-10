import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import { getSortedPublicTshirtsPage } from '@/lib/services/tshirts_service'
import type { Promotion, Tshirt } from '@/types/database'

export type FavoriteTshirt = {
  tshirt: Tshirt
  promotions: Promotion[]
}

// Ids favoritos del perfil, más reciente primero. RLS ("owner selects own
// favorites", ver 20260818000000_favorites.sql) ya restringe esto a
// profile_id = auth.uid(); el filtro .eq es además explícito, mismo
// criterio que addresses_service.ts.
async function getFavoriteTshirtIds(profileId: string): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('favorites')
    .select('tshirt_id')
    .eq('profile_id', profileId)
    .order('created_at', { ascending: false })

  handleError(error)

  return (data ?? []).map((row) => row.tshirt_id as string)
}

// Camisetas favoritas del perfil, listas para el mismo ProductGrid/
// ProductCard del catálogo (ver FavoritesSection.tsx) — reutiliza
// getSortedPublicTshirtsPage (mismo filtro de visibilidad pública que
// "Sale", ver getSaleTshirtsPage en tshirts_service.ts) en vez de duplicar
// el join de imágenes/variantes/promociones. pageSize explícito = todos
// los ids: getSortedPublicTshirtsPage pagina por defecto (20), y acá se
// necesitan todos los favoritos de una sola vez.
export async function getFavoriteTshirts(profileId: string): Promise<FavoriteTshirt[]> {
  const ids = await getFavoriteTshirtIds(profileId)
  if (ids.length === 0) return []

  const { items, promotionsByProduct } = await getSortedPublicTshirtsPage({ ids }, { pageSize: ids.length })

  // getSortedPublicTshirtsPage ordena por promoción/display_order
  // (irrelevante acá) — se reordena según `ids` (más reciente favorito
  // primero) para que "Mis Favoritos" respete el orden en que se
  // agregaron. Una camiseta favorita que dejó de ser pública (oculta o de
  // categoría desactivada) simplemente no aparece, igual que en "Sale".
  const itemById = new Map(items.map((item) => [item.id, item]))
  return ids
    .map((id) => itemById.get(id))
    .filter((tshirt): tshirt is Tshirt => Boolean(tshirt))
    .map((tshirt) => ({ tshirt, promotions: promotionsByProduct.get(tshirt.id) ?? [] }))
}
