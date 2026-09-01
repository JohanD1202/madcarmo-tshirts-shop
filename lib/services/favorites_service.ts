import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import { getSortedPublicTshirtsPage } from '@/lib/services/tshirts_service'
import { getSortedPublicCapsPage } from '@/lib/services/caps_service'
import { getSortedPublicCombosPage } from '@/lib/services/combos_service'
import { getActivePromotionsForCaps } from '@/lib/services/promotions_service'
import type { Cap, Combo, Promotion, Tshirt } from '@/types/database'

export type FavoriteTshirt = {
  tshirt: Tshirt
  promotions: Promotion[]
}

export type FavoriteCap = {
  cap: Cap
  promotions: Promotion[]
}

export type FavoriteCombo = {
  combo: Combo
}

type FavoriteIdsByType = { tshirt_id: string[]; cap_id: string[]; combo_id: string[] }

// Ids favoritos del perfil, agrupados por tipo de producto (tshirt_id/
// cap_id/combo_id, ver 20260818010000_favorites_caps_combos.sql), más
// reciente primero dentro de cada tipo. Una sola consulta a `favorites` con
// las 3 columnas (en vez de una consulta por columna): CHECK
// favorites_exactly_one_product garantiza que cada fila trae exactamente
// una de las tres no-NULL, así que separarlas en JS por tipo mientras se
// recorre el resultado (ya ordenado por created_at desc) conserva el mismo
// orden "más reciente primero" que antes tenía cada consulta individual,
// sin tener que volver a ordenar por tipo. RLS ("owner selects own
// favorites", ver 20260818000000_favorites.sql) ya restringe esto a
// profile_id = auth.uid(); el filtro .eq es además explícito, mismo
// criterio que addresses_service.ts.
//
// Envuelta en React cache(): getFavoriteTshirts/getFavoriteCaps/
// getFavoriteCombos se llaman en paralelo para el MISMO profileId dentro
// del mismo request (ver app/mi-cuenta/favoritos/page.tsx) — cache()
// dedupe también llamadas concurrentes con los mismos argumentos, así que
// las 3 comparten esta única consulta en vez de una por columna.
const getFavoriteIdsByType = cache(async (profileId: string): Promise<FavoriteIdsByType> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('favorites')
    .select('tshirt_id, cap_id, combo_id')
    .eq('profile_id', profileId)
    .order('created_at', { ascending: false })

  handleError(error)

  const result: FavoriteIdsByType = { tshirt_id: [], cap_id: [], combo_id: [] }
  for (const row of (data ?? []) as { tshirt_id: string | null; cap_id: string | null; combo_id: string | null }[]) {
    if (row.tshirt_id) result.tshirt_id.push(row.tshirt_id)
    else if (row.cap_id) result.cap_id.push(row.cap_id)
    else if (row.combo_id) result.combo_id.push(row.combo_id)
  }
  return result
})

async function getFavoriteProductIds(profileId: string, column: 'tshirt_id' | 'cap_id' | 'combo_id'): Promise<string[]> {
  const idsByType = await getFavoriteIdsByType(profileId)
  return idsByType[column]
}

// Camisetas favoritas del perfil, listas para el mismo ProductGrid/
// ProductCard del catálogo (ver FavoritesSection.tsx) — reutiliza
// getSortedPublicTshirtsPage (mismo filtro de visibilidad pública que
// "Sale", ver getSaleTshirtsPage en tshirts_service.ts) en vez de duplicar
// el join de imágenes/variantes/promociones. pageSize explícito = todos
// los ids: getSortedPublicTshirtsPage pagina por defecto (20), y acá se
// necesitan todos los favoritos de una sola vez.
export async function getFavoriteTshirts(profileId: string): Promise<FavoriteTshirt[]> {
  const ids = await getFavoriteProductIds(profileId, 'tshirt_id')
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

// Gorras favoritas del perfil, listas para el mismo CapGrid/CapCard del
// catálogo (ver FavoritesSection.tsx) — mismo criterio que
// getFavoriteTshirts, reutilizando getSortedPublicCapsPage en vez de
// duplicar el join de imágenes/variantes. Las promociones vigentes de cada
// gorra (targets cap_id + applies_to_all_caps) se resuelven con
// getActivePromotionsForCaps, igual que getFavoriteTshirts hace para
// camisetas — así la tarjeta de Favoritos muestra el mismo precio con
// descuento que /gorras.
export async function getFavoriteCaps(profileId: string): Promise<FavoriteCap[]> {
  const ids = await getFavoriteProductIds(profileId, 'cap_id')
  if (ids.length === 0) return []

  const { items } = await getSortedPublicCapsPage({ ids }, { pageSize: ids.length })
  const promotionsByCap = await getActivePromotionsForCaps(items.map((item) => item.id))

  const itemById = new Map(items.map((item) => [item.id, item]))
  return ids
    .map((id) => itemById.get(id))
    .filter((cap): cap is Cap => Boolean(cap))
    .map((cap) => ({ cap, promotions: promotionsByCap.get(cap.id) ?? [] }))
}

// Combos favoritos del perfil, listos para el mismo ComboGrid/ComboCard del
// catálogo (ver FavoritesSection.tsx) — mismo criterio que
// getFavoriteTshirts/getFavoriteCaps, reutilizando getSortedPublicCombosPage.
export async function getFavoriteCombos(profileId: string): Promise<FavoriteCombo[]> {
  const ids = await getFavoriteProductIds(profileId, 'combo_id')
  if (ids.length === 0) return []

  const { items } = await getSortedPublicCombosPage({ ids }, { pageSize: ids.length })

  const itemById = new Map(items.map((item) => [item.id, item]))
  return ids
    .map((id) => itemById.get(id))
    .filter((combo): combo is Combo => Boolean(combo))
    .map((combo) => ({ combo }))
}
