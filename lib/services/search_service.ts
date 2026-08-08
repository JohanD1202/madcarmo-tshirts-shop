import { TshirtsRepositoryImpl } from '@/lib/infrastructure/repositories/tshirts_repository_impl'
import { TshirtsDatasourceImpl } from '@/lib/infrastructure/datasources/tshirts_datasource_impl'
import { getPublicTshirtsPage } from '@/lib/services/tshirts_service'
import { getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import type { Promotion, Tshirt } from '@/types/database'

const repo = new TshirtsRepositoryImpl(new TshirtsDatasourceImpl())

export const SEARCH_MIN_QUERY_LENGTH = 2
export const SEARCH_SUGGESTIONS_LIMIT = 8
export const SEARCH_PRODUCTS_LIMIT = 8

export type SearchProduct = Tshirt & { promotions: Promotion[] }

export type SearchResult = {
  suggestions: string[]
  products: SearchProduct[]
}

const EMPTY_RESULT: SearchResult = { suggestions: [], products: [] }

// Punto único de expansión del buscador: hoy solo consulta por título
// (repo.searchTitleSuggestions + el filtro `search` de getPublicTshirtsPage,
// que ya matchea `name`/`reference`). Buscar también por descripción,
// etiquetas, colección, artista o género implica sumar una función hermana
// que resuelva ids/sugerencias por ese campo y fusionar sus resultados aquí
// (ej. con un Set para deduplicar ids de producto y sugerencias), sin tocar
// el hook, la API route ni los componentes que consumen este servicio.
export async function searchProducts(rawQuery: string): Promise<SearchResult> {
  const term = rawQuery.trim()
  if (term.length < SEARCH_MIN_QUERY_LENGTH) return EMPTY_RESULT

  const [suggestions, page] = await Promise.all([
    repo.searchTitleSuggestions(term, SEARCH_SUGGESTIONS_LIMIT),
    getPublicTshirtsPage({ search: term }, { pageSize: SEARCH_PRODUCTS_LIMIT }),
  ])

  if (page.items.length === 0) return { suggestions, products: [] }

  const promotionsByProduct = await getActivePromotionsForProducts(
    page.items.map((product) => ({
      id: product.id,
      categoryIds: product.categories.map((category) => category.id),
      tagIds: product.tags.map((tag) => tag.id),
      genderIds: product.genders.map((gender) => gender.id),
    }))
  )

  const products = page.items.map((product) => ({
    ...product,
    promotions: promotionsByProduct.get(product.id) ?? [],
  }))

  return { suggestions, products }
}
