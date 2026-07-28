import { cache } from 'react'
import { notFound } from 'next/navigation'
import { TshirtsRepositoryImpl } from '@/lib/infrastructure/repositories/tshirts_repository_impl'
import { TshirtsDatasourceImpl } from '../infrastructure/datasources/tshirts_datasource_impl'
import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type { TshirtInsert, TshirtUpdate, TshirtVariantInsert, Tshirt, Promotion } from '@/types/database'
import type { TshirtsPageFilters, TshirtsPageParams, TshirtsPageResult } from '@/lib/infrastructure/datasources/tshirts_datasource'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { getTshirtIdsOnSale, getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'

const repo = new TshirtsRepositoryImpl(new TshirtsDatasourceImpl())

const DEFAULT_PAGE_SIZE = 20

export type AdminTshirtFilters = Omit<TshirtsPageFilters, 'onlyPublic' | 'ids'> & { sale?: boolean }

export async function getTshirts() {
  return repo.getTshirts()
}

// Listado mínimo (id, name) para selects del admin (ej. asignar una
// promoción a una camiseta puntual) sin traer imágenes/variantes de cada
// una — evita pagar el costo del join completo solo para poblar un <select>.
export async function getTshirtsLite(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('tshirt').select('id, name').order('name')

  handleError(error)

  return data ?? []
}

export async function getTshirt(id: string) {
  return repo.getTshirt(id)
}

// Listado para el admin: sin filtro de visibilidad (el admin debe poder ver
// y gestionar camisetas ocultas o de categorías desactivadas). `sale` se
// resuelve aquí (no en el datasource, que no debe conocer `promotions`) a
// un conjunto de ids antes de delegar la query paginada al repositorio.
export async function getAdminTshirtsPage(
  filters: AdminTshirtFilters,
  params: Partial<TshirtsPageParams> = {}
): Promise<TshirtsPageResult> {
  const { sale, ...rest } = filters
  const pageParams = { page: params.page ?? 1, pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE }

  if (sale) {
    const ids = Array.from(await getTshirtIdsOnSale())
    if (ids.length === 0) return { items: [], total: 0 }
    return repo.getTshirtsPage({ ...rest, ids }, pageParams)
  }

  return repo.getTshirtsPage(rest, pageParams)
}

// Listado para el storefront: solo camisetas visibles cuya categoría esté
// activa (ver migraciones de tshirt.is_visible / categories.active).
export async function getPublicTshirtsPage(
  filters: Omit<TshirtsPageFilters, 'onlyPublic' | 'visibility'> = {},
  params: Partial<TshirtsPageParams> = {}
): Promise<TshirtsPageResult> {
  return repo.getTshirtsPage(
    { ...filters, onlyPublic: true },
    { page: params.page ?? 1, pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE }
  )
}

export type SortedTshirtsPageResult = TshirtsPageResult & {
  promotionsByProduct: Map<string, Promotion[]>
}

// % de descuento efectivo de un producto respecto a sus promociones vigentes,
// usado únicamente para ordenar (ver getSortedPublicTshirtsPage). Sin
// promoción: -1 (por debajo de cualquier producto promocionado). Con
// promoción pero sin rebaja de precio (free_shipping solo): 0 — así queda
// después de cualquier % > 0 sin necesitar una condición aparte por
// discount_type. Con percentage/fixed_amount: % real (originalPrice → finalPrice).
function effectiveDiscountPercent(price: number, promotions: Promotion[]): number {
  if (promotions.length === 0) return -1

  const { hasDiscount, originalPrice, finalPrice } = computeDiscountedPrice(price, promotions)
  if (!hasDiscount || originalPrice === 0) return 0

  return ((originalPrice - finalPrice) / originalPrice) * 100
}

// Listado público ordenado por promoción: primero los productos con mayor
// % de descuento vigente, luego el resto (ver effectiveDiscountPercent).
// El orden y la paginación se resuelven sobre el conjunto filtrado completo
// (getTshirtRankingRows, sin range()) — no reordenando una página ya
// recortada por created_at, que daría un resultado incorrecto en la página 2
// en adelante. El desempate entre productos con igual score es el orden por
// defecto (created_at desc, con el que ya viene getTshirtRankingRows),
// preservado porque Array.prototype.sort es estable.
export async function getSortedPublicTshirtsPage(
  filters: Omit<TshirtsPageFilters, 'onlyPublic' | 'visibility'> = {},
  params: Partial<TshirtsPageParams> = {}
): Promise<SortedTshirtsPageResult> {
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE

  const rows = await repo.getTshirtRankingRows({ ...filters, onlyPublic: true })
  if (rows.length === 0) return { items: [], total: 0, promotionsByProduct: new Map() }

  const promotionsByProduct = await getActivePromotionsForProducts(
    rows.map((row) => ({ id: row.id, categoryId: row.categoryId }))
  )

  const ranked = rows
    .map((row) => ({
      id: row.id,
      score: effectiveDiscountPercent(row.price, promotionsByProduct.get(row.id) ?? []),
    }))
    .sort((a, b) => b.score - a.score)

  const total = ranked.length
  const from = (page - 1) * pageSize
  const pageIds = ranked.slice(from, from + pageSize).map((row) => row.id)

  if (pageIds.length === 0) return { items: [], total, promotionsByProduct: new Map() }

  const pageItems = await repo.getTshirtsByIds(pageIds)
  const itemById = new Map(pageItems.map((item) => [item.id, item]))
  const items = pageIds.map((id) => itemById.get(id)).filter((item): item is Tshirt => Boolean(item))

  const pagePromotions = new Map(pageIds.map((id) => [id, promotionsByProduct.get(id) ?? []]))

  return { items, total, promotionsByProduct: pagePromotions }
}

// Listado público de "Sale": mismo criterio que usa getAdminTshirtsPage
// para su filtro `sale` (ids resueltos por promotions_service), pero siempre
// filtrando por visibilidad pública y ordenado por % de descuento vigente
// (ver getSortedPublicTshirtsPage). getTshirtIdsOnSale() ya deduplica
// productos cubiertos por promoción directa o heredada de categoría.
export async function getSaleTshirtsPage(params: Partial<TshirtsPageParams> = {}): Promise<SortedTshirtsPageResult> {
  const ids = Array.from(await getTshirtIdsOnSale())
  if (ids.length === 0) return { items: [], total: 0, promotionsByProduct: new Map() }

  return getSortedPublicTshirtsPage({ ids }, params)
}

// Ficha pública de producto: aplica el mismo filtro de visibilidad que el
// listado público, para que un link directo a un producto oculto no lo
// exponga igual. Llama notFound() en vez de devolver null para que las
// páginas consumidoras no tengan que repetir la validación. Envuelta en
// React cache(): generateMetadata y el propio page component la llaman con
// el mismo slug dentro del mismo request, y así se resuelve con una sola
// consulta en vez de dos.
export const getTshirtBySlug = cache(async (slug: string): Promise<Tshirt> => {
  const tshirt = await repo.getTshirtBySlug(slug, true)
  if (!tshirt) notFound()
  return tshirt
})

// Genera un slug único a partir de un texto base (nombre o slug propuesto
// por el admin). `excludeId` evita que una camiseta choque contra su
// propio slug actual al editar sin cambiarlo.
export async function generateUniqueTshirtSlug(base: string, excludeId?: string): Promise<string> {
  return ensureUniqueSlug(slugify(base), (candidate) => repo.slugExists(candidate, excludeId))
}

export async function createTshirt(tshirt: TshirtInsert) {
  return repo.createTshirt(tshirt)
}

export async function updateTshirt(id: string, updates: TshirtUpdate) {
  return repo.updateTshirt(id, updates)
}

export async function deleteTshirt(id: string) {
  return repo.deleteTshirt(id)
}

export async function addTshirtImage(tshirtId: string, url: string, sequence: number) {
  return repo.addImage(tshirtId, url, sequence)
}

export async function deleteTshirtImage(imageId: string) {
  return repo.deleteImage(imageId)
}

export async function setMainTshirtImage(tshirtId: string, imageId: string) {
  return repo.setMainImage(tshirtId, imageId)
}

export async function addTshirtVariant(variant: TshirtVariantInsert) {
  return repo.addVariant(variant)
}

export async function addTshirtVariants(variants: TshirtVariantInsert[]) {
  return repo.addVariants(variants)
}

export async function updateTshirtVariant(id: string, available: boolean) {
  return repo.updateVariant(id, { available })
}

export async function deleteTshirtVariant(id: string) {
  return repo.deleteVariant(id)
}
