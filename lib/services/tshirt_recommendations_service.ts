import { TshirtsRepositoryImpl } from '@/lib/infrastructure/repositories/tshirts_repository_impl'
import { TshirtsDatasourceImpl } from '@/lib/infrastructure/datasources/tshirts_datasource_impl'
import { pickRecommendedIds, type RecommendationCandidate } from '@/lib/tshirts/recommendation_algorithm'
import type { Tshirt } from '@/types/database'

const repo = new TshirtsRepositoryImpl(new TshirtsDatasourceImpl())

// "Tipo" de producto para el algoritmo de recomendación (ver
// recommendation_algorithm.ts) — constante porque esta página solo
// recomienda camisetas; el propio algoritmo es genérico por si algún día
// Gorras/Combos reutilizan la misma cascada de prioridad con su propio tipo.
const PRODUCT_TYPE = 'tshirt'

// "Productos recomendados" del detalle de camiseta (ver app/producto/[slug]/page.tsx):
// hasta 12, priorizando colección/etiquetas compartidas (ver
// recommendation_algorithm.ts), sin N+1 — dos consultas en total:
//   1. getTshirtRankingRows({ onlyPublic: true }): fila liviana (id +
//      categoryIds + tagIds) de TODO el catálogo público, ya usada por
//      getSortedPublicTshirtsPage — se reutiliza tal cual, sin una consulta
//      por candidato.
//   2. getTshirtsByIds(ids): una sola consulta con `.in('id', ids)` para
//      traer las filas completas (imagen + variantes) SOLO de los ids ya
//      elegidos por el algoritmo.
// El orden de salida respeta el de `ids` (prioridad más alta primero) —
// getTshirtsByIds no garantiza ese orden por sí solo (`.in()` de Supabase).
export async function getRecommendedTshirtsForProduct(product: Tshirt): Promise<Tshirt[]> {
  const rows = await repo.getTshirtRankingRows({ onlyPublic: true })

  const catalog: RecommendationCandidate[] = rows.map((row) => ({
    id: row.id,
    type: PRODUCT_TYPE,
    categoryIds: row.categoryIds,
    tagIds: row.tagIds,
  }))

  const current: RecommendationCandidate = {
    id: product.id,
    type: PRODUCT_TYPE,
    categoryIds: product.categories.map((category) => category.id),
    tagIds: product.tags.map((tag) => tag.id),
  }

  const ids = pickRecommendedIds(current, catalog)
  if (ids.length === 0) return []

  const items = await repo.getTshirtsByIds(ids)
  const itemById = new Map(items.map((item) => [item.id, item]))

  return ids.map((id) => itemById.get(id)).filter((item): item is Tshirt => Boolean(item))
}
