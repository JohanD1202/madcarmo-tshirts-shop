import { cache } from 'react'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import { CapsRepositoryImpl } from '@/lib/infrastructure/repositories/caps_repository_impl'
import { CapsDatasourceImpl } from '@/lib/infrastructure/datasources/caps_datasource_impl'
import type { CapsPageFilters, CapsPageParams, CapsPageResult } from '@/lib/infrastructure/datasources/caps_datasource'
import type { CapInsert, CapUpdate } from '@/types/database'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { generateCapSeoText } from '@/lib/seo/seo_generator'
import { sanitizeDescriptionHtml } from '@/lib/utils/rich_description'
import { persistDisplayOrder, getNextDisplayOrder } from '@/lib/utils/reorder'

// Input del panel "Modificar SEO" (ver components/admin/SeoEditor.tsx) —
// mismo contrato que TshirtSeoInput en tshirts_service.ts.
export type CapSeoInput = {
  slug?: string
  metaTitle?: string
  metaDescription?: string
  seoAuto: boolean
}

const repo = new CapsRepositoryImpl(new CapsDatasourceImpl())

const DEFAULT_PAGE_SIZE = 20

export type AdminCapFilters = Omit<CapsPageFilters, 'onlyPublic' | 'ids'>

export async function getCap(id: string) {
  return repo.getCap(id)
}

// Resuelve una gorra por su referencia (MDCG-0001...) — mismo contrato que
// getTshirtByReference en tshirts_service.ts (usado por el picker de
// "Gorras incluidas" de ComboForm vía resolveProductReferenceAction en
// admin_combos_actions.ts): case-insensitive, comparado con `.eq()` sobre
// la referencia ya normalizada a mayúsculas. `color` viaja incluido (a
// diferencia de getTshirtByReference, que no tiene un único color): una
// gorra tiene un único color fijo a nivel de producto (ver cap.color,
// 20260828000002_cap_color.sql), usado por ComboProductsPicker.tsx para
// mostrarlo de solo lectura debajo de la referencia resuelta.
export async function getCapByReference(reference: string): Promise<{ id: string; name: string; reference: string; color: string } | null> {
  const normalized = reference.trim().toUpperCase()
  if (!normalized) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('cap')
    .select('id, name, reference, color')
    .eq('reference', normalized)
    .maybeSingle()

  handleError(error)

  return data
}

// Listado para el admin: sin filtro de visibilidad (el admin debe poder ver
// y gestionar gorras ocultas). Mismo contrato que getAdminTshirtsPage.
export async function getAdminCapsPage(
  filters: AdminCapFilters,
  params: Partial<CapsPageParams> = {}
): Promise<CapsPageResult> {
  return repo.getCapsPage(
    { ...filters, orderBy: 'display_order' },
    { page: params.page ?? 1, pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE }
  )
}

// Listado para el storefront: solo gorras visibles. A diferencia de
// getPublicTshirtsPage, no depende de ninguna categoría activa (Gorras no
// tiene categorías).
export async function getPublicCapsPage(
  filters: Omit<CapsPageFilters, 'onlyPublic' | 'visibility'> = {},
  params: Partial<CapsPageParams> = {}
): Promise<CapsPageResult> {
  return repo.getCapsPage(
    { ...filters, onlyPublic: true },
    { page: params.page ?? 1, pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE }
  )
}

// Listado público ordenado: a diferencia de
// getSortedPublicTshirtsPage/getSaleTshirtsPage, Gorras no participa del
// sistema de promociones en este alcance (promotion_products no tiene
// columna cap_id — ver 20260828000005_checkout_support_cap_product_type.sql),
// así que no hace falta ninguna fase de "ranking" por promoción vigente: el
// propio getPublicCapsPage con orderBy: 'display_order' ya refleja el orden
// manual del admin. Se mantiene como función propia (en vez de que
// app/gorras/page.tsx llame a getPublicCapsPage directo) para que la
// intención "listado ordenado para la tienda" quede explícita, igual nombre
// que su equivalente de camisetas.
export async function getSortedPublicCapsPage(
  filters: Omit<CapsPageFilters, 'onlyPublic' | 'visibility'> = {},
  params: Partial<CapsPageParams> = {}
): Promise<CapsPageResult> {
  return getPublicCapsPage({ ...filters, orderBy: 'display_order' }, params)
}

// Ficha pública de gorra: mismo criterio que getTshirtBySlug (visibilidad
// pública + notFound() en vez de null, cacheado por request).
export const getCapBySlug = cache(async (slug: string) => {
  const cap = await repo.getCapBySlug(slug, true)
  if (!cap) notFound()
  return cap
})

// Ids de TODAS las gorras ordenadas por display_order — mismo rol que
// getFullTshirtOrderIds en tshirts_service.ts (reorden + cálculo de rango).
async function getFullCapOrderIds(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string[]> {
  const { data, error } = await supabase.from('cap').select('id').order('display_order', { ascending: true })

  handleError(error)

  return (data ?? []).map((row) => row.id as string)
}

// Rango (posición 1..N dentro del catálogo completo) de cada gorra según
// display_order — mismo rol que getTshirtOrderRanks, usado por la columna
// "Orden" de /admin/gorras.
export async function getCapOrderRanks(): Promise<Map<string, number>> {
  const supabase = await createClient()
  const ids = await getFullCapOrderIds(supabase)

  return new Map(ids.map((id, index) => [id, index + 1]))
}

// Mismo algoritmo que reorderTshirtsSubset: intercala el subconjunto visible
// (filtrado/paginado) dentro del orden completo, sin asumir que sea un tramo
// contiguo.
export async function reorderCapsSubset(orderedIds: string[]): Promise<void> {
  const supabase = await createClient()
  const fullIds = await getFullCapOrderIds(supabase)

  const fullIdsSet = new Set(fullIds)
  const stillVisibleIds = orderedIds.filter((id) => fullIdsSet.has(id))

  const visibleIds = new Set(stillVisibleIds)
  let cursor = 0
  const nextFullIds = fullIds.map((id) => (visibleIds.has(id) ? stillVisibleIds[cursor++] : id))

  await persistDisplayOrder(supabase, 'cap', nextFullIds)
}

// Mismo mecanismo que moveTshirtToPosition: reubica una gorra a la posición
// 1..N indicada dentro del catálogo completo.
export async function moveCapToPosition(capId: string, targetPosition: number): Promise<void> {
  const supabase = await createClient()
  const fullIds = await getFullCapOrderIds(supabase)

  const currentIndex = fullIds.indexOf(capId)
  if (currentIndex === -1) throw new AppError('La gorra ya no existe', 'CAP_NOT_FOUND')

  const targetIndex = Math.min(Math.max(Math.trunc(targetPosition), 1), fullIds.length) - 1

  fullIds.splice(currentIndex, 1)
  fullIds.splice(targetIndex, 0, capId)

  await persistDisplayOrder(supabase, 'cap', fullIds)
}

// Genera un slug único a partir de un texto base — mismo contrato que
// generateUniqueTshirtSlug.
export async function generateUniqueCapSlug(base: string, excludeId?: string): Promise<string> {
  return ensureUniqueSlug(slugify(base), (candidate) => repo.slugExists(candidate, excludeId))
}

// Creación mínima: nombre/descripción/precio/género/color/colección(+etiquetas
// opcionales) + imagen principal + la única variante de talla ('U'). Mismo
// contrato/flujo que createTshirt: SEO siempre automático al crear
// (seo_auto = true), display_order asignado al final y luego reubicado en
// la posición 1 (mismo criterio "recién creada aparece primero" que
// camisetas).
export async function createCap(
  cap: Omit<CapInsert, 'slug' | 'meta_title' | 'meta_description' | 'seo_auto' | 'display_order'>
) {
  const supabase = await createClient()
  const slug = await generateUniqueCapSlug(cap.name)
  const seo = generateCapSeoText(cap.name)
  const displayOrder = await getNextDisplayOrder(supabase, 'cap')

  const created = await repo.createCap({
    ...cap,
    description: sanitizeDescriptionHtml(cap.description),
    slug,
    meta_title: seo.metaTitle,
    meta_description: seo.metaDescription,
    seo_auto: true,
    display_order: displayOrder,
  })

  // Se captura la fila insertada (con su `id`) — createCapAction la necesita
  // para poder fijar el inventario inicial de esta única variante recién
  // creada (ver setCapVariantStock en admin_caps_actions.ts).
  const variant = await repo.addVariant({ cap_id: created.id, size: 'U', available: true })
  await moveCapToPosition(created.id, 1)

  return { ...created, display_order: 1, variant }
}

// Mismo contrato que updateTshirt: si `name` cambia y la gorra sigue en
// seo_auto, regenera slug/meta_title/meta_description junto con el nombre.
export async function updateCap(id: string, updates: CapUpdate) {
  const payload: CapUpdate = { ...updates }

  if (updates.description !== undefined) {
    payload.description = sanitizeDescriptionHtml(updates.description)
  }

  if (updates.slug) {
    payload.slug = await generateUniqueCapSlug(updates.slug, id)
  }

  if (updates.name) {
    const current = await repo.getCap(id)
    if (current?.seo_auto) {
      const seo = generateCapSeoText(updates.name)
      payload.slug = await generateUniqueCapSlug(updates.name, id)
      payload.meta_title = seo.metaTitle
      payload.meta_description = seo.metaDescription
    }
  }

  return repo.updateCap(id, payload)
}

// Usado exclusivamente por el panel "Modificar SEO" — mismo contrato que
// updateTshirtSeo.
export async function updateCapSeo(id: string, input: CapSeoInput) {
  if (input.seoAuto) {
    const current = await repo.getCap(id)
    if (!current) throw new AppError('La gorra ya no existe', 'CAP_NOT_FOUND')

    const seo = generateCapSeoText(current.name)
    return updateCap(id, {
      seo_auto: true,
      slug: current.name,
      meta_title: seo.metaTitle,
      meta_description: seo.metaDescription,
    })
  }

  const payload: CapUpdate = { seo_auto: false }
  if (input.slug !== undefined) payload.slug = input.slug
  if (input.metaTitle !== undefined) payload.meta_title = input.metaTitle.trim() || null
  if (input.metaDescription !== undefined) payload.meta_description = input.metaDescription.trim() || null

  return updateCap(id, payload)
}

export async function deleteCap(id: string) {
  return repo.deleteCap(id)
}

export async function addCapImage(capId: string, url: string, sequence: number) {
  return repo.addImage(capId, url, sequence)
}

export async function deleteCapImage(imageId: string) {
  return repo.deleteImage(imageId)
}

export async function setMainCapImage(capId: string, imageId: string) {
  return repo.setMainImage(capId, imageId)
}
