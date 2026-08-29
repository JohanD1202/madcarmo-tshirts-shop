import { cache } from 'react'
import { notFound } from 'next/navigation'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import { CombosRepositoryImpl } from '@/lib/infrastructure/repositories/combos_repository_impl'
import { CombosDatasourceImpl } from '@/lib/infrastructure/datasources/combos_datasource_impl'
import type { CombosPageFilters, CombosPageParams, CombosPageResult } from '@/lib/infrastructure/datasources/combos_datasource'
import type { AdminOrderItemCombo, Combo, ComboInsert, ComboUpdate, Size } from '@/types/database'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { generateComboSeoText } from '@/lib/seo/seo_generator'
import { sanitizeDescriptionHtml } from '@/lib/utils/rich_description'
import { persistDisplayOrder, getNextDisplayOrder } from '@/lib/utils/reorder'
import { getComboIdsOnSale } from '@/lib/services/promotions_service'

// Input del panel "Modificar SEO" — mismo contrato que CapSeoInput en
// caps_service.ts.
export type ComboSeoInput = {
  slug?: string
  metaTitle?: string
  metaDescription?: string
  seoAuto: boolean
}

const repo = new CombosRepositoryImpl(new CombosDatasourceImpl())

const DEFAULT_PAGE_SIZE = 20

export type AdminComboFilters = Omit<CombosPageFilters, 'onlyPublic' | 'ids'>

export async function getCombo(id: string) {
  return repo.getCombo(id)
}

// Mapeo de un Combo YA cargado (con combo_tshirt_items/combo_cap_items
// completos, ver getCombo) al shape compartido con order_items
// (AdminOrderItemCombo, ver types/database.ts) — ÚNICA función que hace
// este mapeo, reutilizada por getComboComposition (abajo, un combo por id)
// y por getCombosAssociatedWith* (más abajo, "Combos Asociados" de
// Admin -> Stock): nunca un segundo mapeo de combo_tshirt_items/
// combo_cap_items a "camisetas/gorras incluidas".
function mapComboToComposition(combo: Combo): AdminOrderItemCombo {
  return {
    tshirtItems: combo.combo_tshirt_items.map((item) => ({
      id: item.id,
      name: item.tshirt.name,
      reference: item.tshirt.reference,
      quantity: item.quantity,
      color: item.color,
    })),
    capItems: combo.combo_cap_items.map((item) => ({
      id: item.id,
      name: item.cap.name,
      reference: item.cap.reference,
      quantity: item.quantity,
      color: item.cap.color,
      color_hex: item.cap.color_hex,
    })),
  }
}

// Composición de un Combo ya resuelta (ver mapComboToComposition arriba) —
// reutilizada tanto por orders_service.ts (resolveOrderItemsDetail, para el
// detalle de pedido en Admin/rastreo/correos) como por
// getComboCompositionsAction (lib/actions/stock_availability_actions.ts,
// para el carrito/checkout) — nunca un segundo mapeo. null si el Combo ya
// no existe (nunca lanza).
export async function getComboComposition(id: string): Promise<AdminOrderItemCombo | null> {
  const combo = await getCombo(id)
  return combo ? mapComboToComposition(combo) : null
}

// Mismo mapeo que getComboComposition, para VARIOS combos a la vez — usado
// por getComboCompositionsAction (carrito/checkout, ver
// lib/actions/stock_availability_actions.ts) para resolver todos los
// combos distintos del carrito en UNA invocación de Server Action en vez de
// una por línea de combo (varias filas del carrito, y varios componentes
// que muestran el mismo carrito a la vez — drawer, resumen del checkout —
// podían disparar la misma consulta repetida para el mismo comboId). Mismo
// patrón Promise.all por id que ya usa orders_service.resolveOrderComboDetails.
export async function getComboCompositions(ids: string[]): Promise<Map<string, AdminOrderItemCombo | null>> {
  const uniqueIds = Array.from(new Set(ids))
  const compositions = await Promise.all(uniqueIds.map((id) => getComboComposition(id)))
  return new Map(uniqueIds.map((id, index) => [id, compositions[index]]))
}

// Lista liviana {id, name} para selects (ver getTshirtsLite en
// tshirts_service.ts).
export async function getCombosLite(): Promise<{ id: string; name: string }[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('combo').select('id, name').order('name')

  handleError(error)

  return data ?? []
}

// Resuelve un Combo por su referencia (COMBO-MDC-0001...) — mismo contrato
// case-insensitive que getTshirtByReference/getCapByReference. Usada por
// "Aplicar a Combo" del editor de Promociones (resolvePromotionProductAction).
// `price` es la fuente OFICIAL del precio del Combo (columna combo.price, ver
// 20260829000000_combos.sql: nunca se recalcula sumando componentes).
export async function getComboByReference(
  reference: string
): Promise<{ id: string; name: string; reference: string; price: number } | null> {
  const normalized = reference.trim().toUpperCase()
  if (!normalized) return null

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('combo')
    .select('id, name, reference, price')
    .eq('reference', normalized)
    .maybeSingle()

  handleError(error)

  return data
}

// Listado público: solo Combos visibles — mismo contrato que
// getPublicCapsPage (caps_service.ts). Usado por /combos.
export async function getPublicCombosPage(
  filters: Omit<CombosPageFilters, 'onlyPublic' | 'visibility'> = {},
  params: Partial<CombosPageParams> = {}
): Promise<CombosPageResult> {
  return repo.getCombosPage(
    { ...filters, onlyPublic: true },
    { page: params.page ?? 1, pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE }
  )
}

// Listado público ordenado por display_order — mismo contrato que
// getSortedPublicCapsPage: Combos tampoco participa del ranking por
// promoción vigente en este alcance (solo puede recibir targeting directo,
// ver 20260830010000_combo_promotion_targets.sql), así que orderBy:
// 'display_order' ya refleja el orden manual del admin sin ninguna fase de
// ranking adicional.
export async function getSortedPublicCombosPage(
  filters: Omit<CombosPageFilters, 'onlyPublic' | 'visibility'> = {},
  params: Partial<CombosPageParams> = {}
): Promise<CombosPageResult> {
  return getPublicCombosPage({ ...filters, orderBy: 'display_order' }, params)
}

// Combos en Sale — mismo contrato exacto que getSaleCapsPage en
// caps_service.ts: los ids salen de getComboIdsOnSale() (targets combo_id de
// promociones vigentes; Combos solo admite targeting directo, ver
// 20260830010000_combo_promotion_targets.sql). Sin ninguna promoción vigente
// apuntando a un combo, el listado va vacío — nunca de un flag manual.
export async function getSaleCombosPage(params: Partial<CombosPageParams> = {}): Promise<CombosPageResult> {
  const ids = Array.from(await getComboIdsOnSale())
  if (ids.length === 0) return { items: [], total: 0 }

  return getPublicCombosPage({ ids, orderBy: 'display_order' }, params)
}

// Ficha pública de Combo: mismo criterio que getCapBySlug (visibilidad
// pública + notFound() en vez de null, cacheado por request).
export const getComboBySlug = cache(async (slug: string) => {
  const combo = await repo.getComboBySlug(slug, true)
  if (!combo) notFound()
  return combo
})

// Listado para el admin: sin filtro de visibilidad (el admin debe poder ver
// y gestionar Combos ocultos). Mismo contrato que getAdminCapsPage.
export async function getAdminCombosPage(
  filters: AdminComboFilters,
  params: Partial<CombosPageParams> = {}
): Promise<CombosPageResult> {
  return repo.getCombosPage(
    { ...filters, orderBy: 'display_order' },
    { page: params.page ?? 1, pageSize: params.pageSize ?? DEFAULT_PAGE_SIZE }
  )
}

// Ids de TODOS los Combos ordenados por display_order — mismo rol que
// getFullCapOrderIds en caps_service.ts.
async function getFullComboOrderIds(supabase: Awaited<ReturnType<typeof createClient>>): Promise<string[]> {
  const { data, error } = await supabase.from('combo').select('id').order('display_order', { ascending: true })

  handleError(error)

  return (data ?? []).map((row) => row.id as string)
}

// Rango (posición 1..N dentro del catálogo completo) de cada Combo según
// display_order — usado por la columna "Orden" de /admin/combos.
export async function getComboOrderRanks(): Promise<Map<string, number>> {
  const supabase = await createClient()
  const ids = await getFullComboOrderIds(supabase)

  return new Map(ids.map((id, index) => [id, index + 1]))
}

// Mismo algoritmo que reorderCapsSubset: intercala el subconjunto visible
// (filtrado/paginado) dentro del orden completo, sin asumir que sea un
// tramo contiguo.
export async function reorderCombosSubset(orderedIds: string[]): Promise<void> {
  const supabase = await createClient()
  const fullIds = await getFullComboOrderIds(supabase)

  const fullIdsSet = new Set(fullIds)
  const stillVisibleIds = orderedIds.filter((id) => fullIdsSet.has(id))

  const visibleIds = new Set(stillVisibleIds)
  let cursor = 0
  const nextFullIds = fullIds.map((id) => (visibleIds.has(id) ? stillVisibleIds[cursor++] : id))

  await persistDisplayOrder(supabase, 'combo', nextFullIds)
}

// Mismo mecanismo que moveCapToPosition: reubica un Combo a la posición
// 1..N indicada dentro del catálogo completo.
export async function moveComboToPosition(comboId: string, targetPosition: number): Promise<void> {
  const supabase = await createClient()
  const fullIds = await getFullComboOrderIds(supabase)

  const currentIndex = fullIds.indexOf(comboId)
  if (currentIndex === -1) throw new AppError('El combo ya no existe', 'COMBO_NOT_FOUND')

  const targetIndex = Math.min(Math.max(Math.trunc(targetPosition), 1), fullIds.length) - 1

  fullIds.splice(currentIndex, 1)
  fullIds.splice(targetIndex, 0, comboId)

  await persistDisplayOrder(supabase, 'combo', fullIds)
}

// Genera un slug único a partir de un texto base — mismo contrato que
// generateUniqueCapSlug.
export async function generateUniqueComboSlug(base: string, excludeId?: string): Promise<string> {
  return ensureUniqueSlug(slugify(base), (candidate) => repo.slugExists(candidate, excludeId))
}

// Un Combo nunca puede contener una Camiseta o Gorra marcada como "Bajo
// Pedido" (ver 20260930000000_tshirt_cap_made_to_order.sql). Se valida acá
// —capa de aplicación, antes de escribir— para devolver un error amigable;
// el trigger de base de datos (20261001000000_combo_no_made_to_order_items.sql)
// es la red de seguridad final. Solo consulta si hay ids que revisar.
async function assertNoMadeToOrderComboItems(
  supabase: Awaited<ReturnType<typeof createClient>>,
  tshirtIds: string[],
  capIds: string[]
): Promise<void> {
  if (tshirtIds.length > 0) {
    const { data, error } = await supabase
      .from('tshirt')
      .select('reference')
      .in('id', tshirtIds)
      .eq('made_to_order', true)
    handleError(error)
    if (data && data.length > 0) {
      throw new AppError(
        `No se puede guardar el combo: la camiseta ${data[0].reference} es Bajo Pedido y no puede agregarse a un combo.`,
        'COMBO_CONTAINS_MADE_TO_ORDER'
      )
    }
  }

  if (capIds.length > 0) {
    const { data, error } = await supabase
      .from('cap')
      .select('reference')
      .in('id', capIds)
      .eq('made_to_order', true)
    handleError(error)
    if (data && data.length > 0) {
      throw new AppError(
        `No se puede guardar el combo: la gorra ${data[0].reference} es Bajo Pedido y no puede agregarse a un combo.`,
        'COMBO_CONTAINS_MADE_TO_ORDER'
      )
    }
  }
}

// Creación: nombre/descripción/precio/género/talla/colección(+etiquetas
// opcionales)/productos incluidos + imagen principal. Mismo contrato/flujo
// que createCap: SEO siempre automático al crear (seo_auto = true),
// display_order asignado al final y luego reubicado en la posición 1
// (mismo criterio "recién creado aparece primero" que camisetas/gorras).
export async function createCombo(
  combo: Omit<ComboInsert, 'slug' | 'meta_title' | 'meta_description' | 'seo_auto' | 'display_order'>
) {
  const supabase = await createClient()

  await assertNoMadeToOrderComboItems(
    supabase,
    combo.tshirt_items.map((item) => item.tshirt_id),
    combo.cap_items.map((item) => item.cap_id)
  )

  const slug = await generateUniqueComboSlug(combo.name)
  const seo = generateComboSeoText(combo.name)
  const displayOrder = await getNextDisplayOrder(supabase, 'combo')

  const created = await repo.createCombo({
    ...combo,
    description: sanitizeDescriptionHtml(combo.description),
    slug,
    meta_title: seo.metaTitle,
    meta_description: seo.metaDescription,
    seo_auto: true,
    display_order: displayOrder,
  })

  await moveComboToPosition(created.id, 1)

  return { ...created, display_order: 1 }
}

// Mismo contrato que updateCap: si `name` cambia y el Combo sigue en
// seo_auto, regenera slug/meta_title/meta_description junto con el nombre.
export async function updateCombo(id: string, updates: ComboUpdate) {
  if (updates.tshirt_items !== undefined || updates.cap_items !== undefined) {
    const supabase = await createClient()
    await assertNoMadeToOrderComboItems(
      supabase,
      (updates.tshirt_items ?? []).map((item) => item.tshirt_id),
      (updates.cap_items ?? []).map((item) => item.cap_id)
    )
  }

  const payload: ComboUpdate = { ...updates }

  if (updates.description !== undefined) {
    payload.description = sanitizeDescriptionHtml(updates.description)
  }

  if (updates.slug) {
    payload.slug = await generateUniqueComboSlug(updates.slug, id)
  }

  if (updates.name) {
    const current = await repo.getCombo(id)
    if (current?.seo_auto) {
      const seo = generateComboSeoText(updates.name)
      payload.slug = await generateUniqueComboSlug(updates.name, id)
      payload.meta_title = seo.metaTitle
      payload.meta_description = seo.metaDescription
    }
  }

  return repo.updateCombo(id, payload)
}

// Usado exclusivamente por el panel "Modificar SEO" — mismo contrato que
// updateCapSeo.
export async function updateComboSeo(id: string, input: ComboSeoInput) {
  if (input.seoAuto) {
    const current = await repo.getCombo(id)
    if (!current) throw new AppError('El combo ya no existe', 'COMBO_NOT_FOUND')

    const seo = generateComboSeoText(current.name)
    return updateCombo(id, {
      seo_auto: true,
      slug: current.name,
      meta_title: seo.metaTitle,
      meta_description: seo.metaDescription,
    })
  }

  const payload: ComboUpdate = { seo_auto: false }
  if (input.slug !== undefined) payload.slug = input.slug
  if (input.metaTitle !== undefined) payload.meta_title = input.metaTitle.trim() || null
  if (input.metaDescription !== undefined) payload.meta_description = input.metaDescription.trim() || null

  return updateCombo(id, payload)
}

export async function deleteCombo(id: string) {
  return repo.deleteCombo(id)
}

// Combos (distintos de excludeComboId) que ya incluyen esta camiseta/gorra —
// usado por resolveProductReferenceAction (admin_combos_actions.ts) para el
// mensaje informativo "Esta referencia ya pertenece al combo: X (REF)" del
// picker de referencias (ComboProductsPicker). Consulta directa, sin pasar
// por el repositorio/datasource (mismo criterio pragmático que
// getCombosLite más arriba): es una lectura puntual de solo dos columnas
// sobre una tabla puente, no amerita esa capa completa.
export async function getCombosContainingTshirt(
  tshirtId: string,
  excludeComboId?: string
): Promise<{ name: string; reference: string }[]> {
  const supabase = await createClient()
  let query = supabase.from('combo_tshirt_items').select('combo (name, reference)').eq('tshirt_id', tshirtId)
  if (excludeComboId) query = query.neq('combo_id', excludeComboId)

  const { data, error } = await query

  handleError(error)

  return (data ?? []).map((row) => row.combo as unknown as { name: string; reference: string })
}

export async function getCombosContainingCap(
  capId: string,
  excludeComboId?: string
): Promise<{ name: string; reference: string }[]> {
  const supabase = await createClient()
  let query = supabase.from('combo_cap_items').select('combo (name, reference)').eq('cap_id', capId)
  if (excludeComboId) query = query.neq('combo_id', excludeComboId)

  const { data, error } = await query

  handleError(error)

  return (data ?? []).map((row) => row.combo as unknown as { name: string; reference: string })
}

// Combo asociado a una camiseta/gorra, con su composición COMPLETA (no solo
// el componente que lo relaciona) — usado por "Combos Asociados" dentro de
// "Actualizar Stock" (ver ProductStockAdjustModal.tsx / admin_stock_actions.ts):
// solo informativo, nunca permite editar nada desde ahí. `sizes` es la
// talla (o tallas) que el Combo tiene configuradas — combo_tshirt_items no
// guarda una talla propia por camiseta (es una única talla, o varias, por
// Combo, ver combo_sizes/20260829000000_combos.sql), así que se muestra acá
// a nivel de Combo, no por componente.
export type AssociatedCombo = {
  id: string
  name: string
  reference: string
  sizes: Size[]
  composition: AdminOrderItemCombo
}

// Resuelve id/name/reference/sizes/composición de cada combo en `comboIds`
// reutilizando getCombo (YA trae todo eso en una sola fila, ver
// combos_datasource_impl.ts) — un solo fetch por Combo, nunca uno para los
// metadatos y otro aparte para la composición. Promise.all porque cada
// getCombo es independiente, mismo patrón que getComboCompositions arriba.
async function getCombosAssociatedByIds(comboIds: string[]): Promise<AssociatedCombo[]> {
  const uniqueIds = Array.from(new Set(comboIds))
  if (uniqueIds.length === 0) return []

  const combos = await Promise.all(uniqueIds.map((id) => getCombo(id)))

  return combos
    .filter((combo): combo is Combo => combo !== null)
    .map((combo) => ({
      id: combo.id,
      name: combo.name,
      reference: combo.reference,
      sizes: combo.sizes,
      composition: mapComboToComposition(combo),
    }))
}

// Combos que incluyen esta camiseta — a diferencia de getCombosContainingTshirt
// (solo name/reference, para el picker de "Camisetas incluidas"), acá se
// trae la composición completa de cada Combo (todas sus camisetas Y gorras,
// no solo la que lo relaciona), para el desglose desplegable de "Combos
// Asociados". Una sola consulta liviana (solo combo_id) para saber A CUÁLES
// combos pertenece, delegando la resolución completa en
// getCombosAssociatedByIds — nunca una consulta por combo encontrado.
export async function getCombosAssociatedWithTshirt(tshirtId: string): Promise<AssociatedCombo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('combo_tshirt_items').select('combo_id').eq('tshirt_id', tshirtId)

  handleError(error)

  return getCombosAssociatedByIds((data ?? []).map((row) => row.combo_id as string))
}

// Copia exacta de getCombosAssociatedWithTshirt, para gorras (combo_cap_items).
export async function getCombosAssociatedWithCap(capId: string): Promise<AssociatedCombo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('combo_cap_items').select('combo_id').eq('cap_id', capId)

  handleError(error)

  return getCombosAssociatedByIds((data ?? []).map((row) => row.combo_id as string))
}

export async function addComboImage(comboId: string, url: string, sequence: number) {
  return repo.addImage(comboId, url, sequence)
}

export async function deleteComboImage(imageId: string) {
  return repo.deleteImage(imageId)
}

export async function setMainComboImage(comboId: string, imageId: string) {
  return repo.setMainImage(comboId, imageId)
}
