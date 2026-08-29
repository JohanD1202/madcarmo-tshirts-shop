import { cache } from 'react'
import { notFound } from 'next/navigation'
import { TshirtsRepositoryImpl } from '@/lib/infrastructure/repositories/tshirts_repository_impl'
import { TshirtsDatasourceImpl } from '../infrastructure/datasources/tshirts_datasource_impl'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import type { TshirtInsert, TshirtUpdate, TshirtVariantInsert, Tshirt, Promotion } from '@/types/database'
import type { TshirtsPageFilters, TshirtsPageParams, TshirtsPageResult } from '@/lib/infrastructure/datasources/tshirts_datasource'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { generateTshirtSeoText } from '@/lib/seo/seo_generator'
import { sanitizeDescriptionHtml } from '@/lib/utils/rich_description'
import { getTshirtIdsOnSale, getActivePromotionsForProducts } from '@/lib/services/promotions_service'
import { persistDisplayOrder, getNextDisplayOrder } from '@/lib/utils/reorder'

// Input del panel "Modificar SEO" (ver components/admin/SeoEditor.tsx).
export type TshirtSeoInput = {
  slug?: string
  metaTitle?: string
  metaDescription?: string
  seoAuto: boolean
}

const repo = new TshirtsRepositoryImpl(new TshirtsDatasourceImpl())

const DEFAULT_PAGE_SIZE = 20

export type AdminTshirtFilters = Omit<TshirtsPageFilters, 'onlyPublic' | 'ids'> & { sale?: boolean }

export async function getTshirts() {
  return repo.getTshirts()
}

// Listado mínimo (id, name, reference) para selects del admin (ej. asignar
// una promoción a una camiseta puntual) sin traer imágenes/variantes de
// cada una — evita pagar el costo del join completo solo para poblar un
// <select>.
export async function getTshirtsLite(): Promise<{ id: string; name: string; reference: string }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('tshirt').select('id, name, reference').order('name')

  handleError(error)

  return data ?? []
}

// Resuelve una camiseta por su referencia (MDC-0001...) — usada por el
// picker de "Camisetas incluidas" de ComboForm (ver
// resolveProductReferenceAction en admin_combos_actions.ts) para validar en
// vivo lo que el admin escribe, sin tener que traer/filtrar el catálogo
// completo en el cliente. Case-insensitive: se normaliza a mayúsculas antes
// de comparar (mismo formato en el que el trigger set_tshirt_reference
// siempre las genera, ver 20260730000000_tshirt_reference_auto_generation.sql)
// y se compara con `.eq()` (no `.ilike()`) para poder usar el índice único
// de reference — el input del admin puede venir en cualquier capitalización,
// lo que se guarda/devuelve es siempre la referencia oficial ya almacenada.
export async function getTshirtByReference(
  reference: string
): Promise<{ id: string; name: string; reference: string; made_to_order: boolean; price: number } | null> {
  const normalized = reference.trim().toUpperCase()
  if (!normalized) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tshirt')
    .select('id, name, reference, made_to_order, price')
    .eq('reference', normalized)
    .maybeSingle()

  handleError(error)

  return data
}

export async function getTshirt(id: string) {
  return repo.getTshirt(id)
}

// Colores reales (con al menos una variante) de una camiseta — usado por el
// selector de color de "Camisetas incluidas" en ComboProductsPicker.tsx: un
// Combo debe fijar, por cada camiseta que incluye, un color que exista de
// verdad en tshirt_variants (misma regla que valida en el servidor el
// trigger enforce_combo_tshirt_item_color, ver
// 20260913000000_combo_tshirt_items_color.sql — este helper solo la resuelve
// para poder ofrecerla como opciones en el picker y para validarla acá antes
// de llegar a ese trigger). Distinct sobre tshirt_variants.color sin filtrar
// por `available`: un color oculto del catálogo público sigue siendo un
// color real de la camiseta a efectos de qué puede fijar un Combo.
export async function getTshirtVariantColors(tshirtId: string): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('tshirt_variants').select('color').eq('tshirt_id', tshirtId)

  handleError(error)

  return Array.from(new Set((data ?? []).map((row) => row.color as string)))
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
    return repo.getTshirtsPage({ ...rest, ids, orderBy: 'display_order' }, pageParams)
  }

  return repo.getTshirtsPage({ ...rest, orderBy: 'display_order' }, pageParams)
}

// Ids de TODAS las camisetas ordenados por display_order — usado tanto para
// reordenar (reorderTshirtsSubset/moveTshirtToPosition, que necesitan la
// secuencia completa del catálogo sin importar filtros/paginación) como para
// calcular el rango real de cada fila (getTshirtOrderRanks).
async function getFullTshirtOrderIds(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string[]> {
  const { data, error } = await supabase.from('tshirt').select('id').order('display_order', { ascending: true })

  handleError(error)

  return (data ?? []).map((row) => row.id as string)
}

// Rango (posición 1..N dentro del catálogo completo) de cada camiseta según
// display_order — usado por la columna "Orden" de /admin/camisetas, que debe
// mostrar la posición real aunque el listado esté filtrado/paginado.
export async function getTshirtOrderRanks(): Promise<Map<string, number>> {
  const supabase = await createClient()
  const ids = await getFullTshirtOrderIds(supabase)

  return new Map(ids.map((id, index) => [id, index + 1]))
}

// Reordenamiento drag & drop del subconjunto visible en /admin/camisetas —
// una página del catálogo completo (sin filtros) o un resultado
// filtrado/buscado (subconjunto disperso dentro del catálogo completo, ver
// AdminCamisetasPage). `orderedIds` es el nuevo orden de las camisetas
// actualmente visibles tras el drag.
//
// En vez de reemplazar un tramo contiguo del orden completo por posición
// (válido solo si lo visible ES ese tramo, es decir sin filtros), se recorre
// el orden completo y, cada vez que aparece una camiseta visible, se
// sustituye por la siguiente del nuevo orden: las camisetas no visibles
// (filtradas o en otra página) conservan exactamente su posición relativa, y
// las visibles quedan intercaladas entre ellas según el nuevo orden. Esto
// reproduce el mismo resultado que el reemplazo por tramo cuando lo visible
// es contiguo (listado sin filtros), y además funciona correctamente cuando
// no lo es (listado filtrado/buscado) — una sola implementación para ambos
// casos, se persiste con el mismo two-phase que usan categorías/etiquetas.
export async function reorderTshirtsSubset(orderedIds: string[]): Promise<void> {
  const supabase = await createClient()
  const fullIds = await getFullTshirtOrderIds(supabase)

  // Descarta ids que ya no existan (otro admin borró esa camiseta entre que
  // se cargó la página y se soltó el drag) — si no, `cursor` se desalinea y
  // una camiseta real termina perdiendo su lugar en el fusionado de abajo.
  // Mismo criterio defensivo que moveTshirtToPosition.
  const fullIdsSet = new Set(fullIds)
  const stillVisibleIds = orderedIds.filter((id) => fullIdsSet.has(id))

  const visibleIds = new Set(stillVisibleIds)
  let cursor = 0
  const nextFullIds = fullIds.map((id) => (visibleIds.has(id) ? stillVisibleIds[cursor++] : id))

  await persistDisplayOrder(supabase, 'tshirt', nextFullIds)
}

// "Mover a posición": reubica una camiseta a la posición 1..N indicada dentro
// del catálogo completo (ver botón "Mover..." en /admin/camisetas), sin
// depender de arrastrar a través de la paginación.
export async function moveTshirtToPosition(tshirtId: string, targetPosition: number): Promise<void> {
  const supabase = await createClient()
  const fullIds = await getFullTshirtOrderIds(supabase)

  const currentIndex = fullIds.indexOf(tshirtId)
  if (currentIndex === -1) throw new AppError('La camiseta ya no existe', 'TSHIRT_NOT_FOUND')

  const targetIndex = Math.min(Math.max(Math.trunc(targetPosition), 1), fullIds.length) - 1

  fullIds.splice(currentIndex, 1)
  fullIds.splice(targetIndex, 0, tshirtId)

  await persistDisplayOrder(supabase, 'tshirt', fullIds)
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

// Listado público ordenado por promoción: primero las camisetas con al menos
// una promoción vigente, luego el resto — ambos grupos ordenados por
// display_order (orden manual del admin, ver lib/utils/reorder.ts). El orden
// y la paginación se resuelven sobre el conjunto filtrado completo
// (getTshirtRankingRows, sin range()) — no reordenando una página ya
// recortada, que daría un resultado incorrecto en la página 2 en adelante.
export async function getSortedPublicTshirtsPage(
  filters: Omit<TshirtsPageFilters, 'onlyPublic' | 'visibility'> = {},
  params: Partial<TshirtsPageParams> = {}
): Promise<SortedTshirtsPageResult> {
  const page = params.page ?? 1
  const pageSize = params.pageSize ?? DEFAULT_PAGE_SIZE

  const rows = await repo.getTshirtRankingRows({ ...filters, onlyPublic: true })
  if (rows.length === 0) return { items: [], total: 0, promotionsByProduct: new Map() }

  const promotionsByProduct = await getActivePromotionsForProducts(
    rows.map((row) => ({ id: row.id, categoryIds: row.categoryIds, tagIds: row.tagIds, genderIds: row.genderIds }))
  )

  const ranked = rows
    .map((row) => ({
      id: row.id,
      hasPromotion: (promotionsByProduct.get(row.id)?.length ?? 0) > 0,
      displayOrder: row.displayOrder,
    }))
    .sort((a, b) => (a.hasPromotion !== b.hasPromotion ? (a.hasPromotion ? -1 : 1) : a.displayOrder - b.displayOrder))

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

// El SEO nunca se personaliza al crear (ver "Modo Automático" en los
// requisitos): slug/meta_title/meta_description siempre se generan desde
// `name` y quedan con seo_auto = true. Si el admin quiere SEO manual, lo
// hace después desde el panel "Modificar SEO" (ver updateTshirtSeo).
export async function createTshirt(
  tshirt: Omit<TshirtInsert, 'slug' | 'meta_title' | 'meta_description' | 'seo_auto' | 'display_order'>
) {
  const supabase = await createClient()
  const slug = await generateUniqueTshirtSlug(tshirt.name)
  const seo = generateTshirtSeoText(tshirt.name)
  // Se inserta al final (getNextDisplayOrder) y de inmediato se reubica en la
  // posición 1 reutilizando moveTshirtToPosition — mismo resultado que si el
  // admin la hubiera arrastrado al inicio del catálogo, sin duplicar el
  // two-phase de persistDisplayOrder.
  const displayOrder = await getNextDisplayOrder(supabase, 'tshirt')

  const created = await repo.createTshirt({
    ...tshirt,
    description: sanitizeDescriptionHtml(tshirt.description),
    slug,
    meta_title: seo.metaTitle,
    meta_description: seo.metaDescription,
    seo_auto: true,
    display_order: displayOrder,
  })

  await moveTshirtToPosition(created.id, 1)

  return { ...created, display_order: 1 }
}

// Si `name` cambia y la camiseta sigue en seo_auto, regenera
// slug/meta_title/meta_description junto con el nombre — así el SEO nunca
// queda desactualizado mientras el admin no lo haya personalizado a mano.
export async function updateTshirt(id: string, updates: TshirtUpdate) {
  const payload: TshirtUpdate = { ...updates }

  if (updates.description !== undefined) {
    payload.description = sanitizeDescriptionHtml(updates.description)
  }

  if (updates.slug) {
    payload.slug = await generateUniqueTshirtSlug(updates.slug, id)
  }

  if (updates.name) {
    const current = await repo.getTshirt(id)
    if (current?.seo_auto) {
      const seo = generateTshirtSeoText(updates.name)
      payload.slug = await generateUniqueTshirtSlug(updates.name, id)
      payload.meta_title = seo.metaTitle
      payload.meta_description = seo.metaDescription
    }
  }

  return repo.updateTshirt(id, payload)
}

// Usado exclusivamente por el panel "Modificar SEO". `seoAuto: true`
// regenera todo desde el nombre vigente (y reactiva el modo automático);
// `seoAuto: false` guarda tal cual lo que el admin escribió y apaga el modo
// automático para que updateTshirt no lo vuelva a sobrescribir.
export async function updateTshirtSeo(id: string, input: TshirtSeoInput) {
  if (input.seoAuto) {
    const current = await repo.getTshirt(id)
    if (!current) throw new AppError('La camiseta ya no existe', 'TSHIRT_NOT_FOUND')

    const seo = generateTshirtSeoText(current.name)
    return updateTshirt(id, {
      seo_auto: true,
      slug: current.name,
      meta_title: seo.metaTitle,
      meta_description: seo.metaDescription,
    })
  }

  const payload: TshirtUpdate = { seo_auto: false }
  if (input.slug !== undefined) payload.slug = input.slug
  if (input.metaTitle !== undefined) payload.meta_title = input.metaTitle.trim() || null
  if (input.metaDescription !== undefined) payload.meta_description = input.metaDescription.trim() || null

  return updateTshirt(id, payload)
}

// Nombres de los Combos que incluyen esta camiseta —
// combo_tshirt_items.tshirt_id tiene ON DELETE RESTRICT hacia tshirt (ver
// 20260829000000_combos.sql: "no se puede borrar una camiseta mientras
// siga formando parte de algún Combo"). Se comprueba ACÁ, antes de
// intentar el DELETE, para nunca dejar que ese RESTRICT reviente con un
// error crudo de Postgres — ver assertTshirtDeletable más abajo.
async function getCombosReferencingTshirt(tshirtId: string): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('combo_tshirt_items')
    .select('combo(name)')
    .eq('tshirt_id', tshirtId)

  handleError(error)

  return ((data ?? []) as unknown as { combo: { name: string } | null }[])
    .map((row) => row.combo?.name)
    .filter((name): name is string => Boolean(name))
}

// Validación preventiva (solo SELECT) antes de eliminar físicamente una
// camiseta — usada por deleteTshirtAction (admin_tshirts_actions.ts). Si la
// camiseta pertenece a algún Combo, lanza un AppError amigable en vez de
// dejar que combo_tshirt_items_tshirt_id_fkey reviente el DELETE.
export async function assertTshirtDeletable(tshirtId: string): Promise<void> {
  const comboNames = await getCombosReferencingTshirt(tshirtId)
  if (comboNames.length === 0) return

  const plural = comboNames.length > 1
  throw new AppError(
    `No se puede eliminar esta camiseta porque pertenece a ${plural ? 'los siguientes Combos' : 'este Combo'}: ${comboNames.join(', ')}. Retírala de ${plural ? 'los Combos asociados' : 'ese Combo'} antes de eliminarla.`,
    'TSHIRT_IN_COMBO'
  )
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

export async function deleteTshirtImages(imageIds: string[]) {
  return repo.deleteImages(imageIds)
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

export type OrderProtectedTshirtVariant = { id: string; color: string; size: string }

// Variantes de `variantIds` que YA tienen algún order_items.tshirt_variant_id
// apuntándolas — nunca pueden eliminarse físicamente sin romper el
// historial de pedidos (order_items_tshirt_variant_id_fkey, ver
// 20260912000000_order_items_variant_fk_per_product_type.sql). Devuelve las
// filas completas (no solo ids) para poder armar un mensaje legible sin una
// segunda consulta.
async function getOrderProtectedTshirtVariants(variantIds: string[]): Promise<OrderProtectedTshirtVariant[]> {
  if (variantIds.length === 0) return []

  const supabase = await createClient()
  const { data: refs, error: refsError } = await supabase
    .from('order_items')
    .select('tshirt_variant_id')
    .in('tshirt_variant_id', variantIds)

  handleError(refsError)

  const referencedIds = Array.from(new Set((refs ?? []).map((row) => row.tshirt_variant_id as string)))
  if (referencedIds.length === 0) return []

  const { data: variants, error: variantsError } = await supabase
    .from('tshirt_variants')
    .select('id, color, size')
    .in('id', referencedIds)

  handleError(variantsError)

  return (variants ?? []) as OrderProtectedTshirtVariant[]
}

function orderProtectedVariantsMessage(variants: OrderProtectedTshirtVariant[]): string {
  const list = variants.map((v) => `${v.color} / ${v.size}`).join(', ')
  if (variants.length > 1) {
    return `No se pueden eliminar estos colores/tallas porque ya forman parte de uno o más pedidos: ${list}. Para conservar el historial de ventas, no pueden eliminarse.`
  }
  return `No se puede eliminar el color/talla "${list}" porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta variante no puede eliminarse.`
}

// Validación preventiva (solo SELECT) antes de eliminar físicamente una o
// varias variantes — usada por deleteTshirtVariant/deleteTshirtVariants
// (mismo criterio para ambas, nunca dos validaciones distintas de "esta
// variante se puede borrar") y por checkTshirtVariantsDeletableAction
// (admin_tshirts_actions.ts, pre-chequeo del submit de "Guardar cambios" en
// TshirtForm.tsx, que puede intentar eliminar varias variantes a la vez).
// Si CUALQUIERA de `variantIds` está protegida, lanza ANTES de borrar
// ninguna — nunca deja una eliminación parcial.
export async function assertTshirtVariantsDeletable(variantIds: string[]): Promise<void> {
  const protectedVariants = await getOrderProtectedTshirtVariants(variantIds)
  if (protectedVariants.length > 0) {
    throw new AppError(orderProtectedVariantsMessage(protectedVariants), 'VARIANT_HAS_ORDERS')
  }
}

export async function deleteTshirtVariant(id: string) {
  await assertTshirtVariantsDeletable([id])
  return repo.deleteVariant(id)
}

export async function deleteTshirtVariants(ids: string[]) {
  await assertTshirtVariantsDeletable(ids)
  return repo.deleteVariants(ids)
}
