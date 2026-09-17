import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import type { Promotion, PromotionInsert, PromotionUpdate } from '@/types/database'

// "Vigente ahora" = el flag `active` más la ventana starts_at/ends_at. Es
// distinto de `active` a secas: una promoción puede estar habilitada
// (active = true) pero programada para el futuro o ya vencida. Se usa para
// el conteo "en Sale" del dashboard y para marcar qué asignaciones están
// realmente aplicando descuento ahora mismo.
export function isPromotionInEffect(promotion: Pick<Promotion, 'active' | 'starts_at' | 'ends_at'>, now = new Date()): boolean {
  if (!promotion.active) return false
  if (promotion.starts_at && new Date(promotion.starts_at) > now) return false
  if (promotion.ends_at && new Date(promotion.ends_at) < now) return false
  return true
}

export type PromotionTargetView = {
  id: string
  type: 'tshirt' | 'cap' | 'category' | 'tag' | 'gender' | 'combo'
  refId: string
  name: string
  // Solo poblado para type 'tshirt' | 'cap' | 'combo': referencia oficial del
  // producto (MDC-/MDCG-/COMBO-MDC-) para el resumen "Referencias
  // seleccionadas" del card/editor.
  reference?: string
}

export type PromotionForTshirt = Promotion & {
  targetId: string
  source: 'product' | 'category' | 'tag' | 'gender'
  // Nombre de la categoría/etiqueta/género de la que se heredó (solo para
  // source !== 'product') — ver getPromotionsForTshirt.
  sourceName?: string
  inEffect: boolean
}

// Mismo shape que PromotionForTshirt, pero para Combos: sin herencia por
// colección/etiqueta/género (ver 20260830010000_combo_promotion_targets.sql
// — Combos solo recibe targeting directo), así que `source` es siempre
// 'product'.
export type PromotionForCombo = Promotion & {
  targetId: string
  source: 'product'
  inEffect: boolean
}

// Cacheada por request: dentro de un mismo render de Home, getSaleTshirtsPage
// (vía getTshirtIdsOnSale) y la resolución de promociones para las demás
// secciones (vía getActivePromotionsForProducts) llaman esto por separado —
// sin cache(), cada una repetía el mismo SELECT completo de `promotions`.
// Siempre devuelve el array crudo de Supabase (nunca mutado in-place por
// ningún llamador de este archivo), así que compartir la misma referencia
// cacheada entre ellos es seguro.
export const getPromotions = cache(async (): Promise<Promotion[]> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('promotions')
    .select('*')
    .order('created_at', { ascending: false })

  handleError(error)

  return data ?? []
})

export async function getPromotion(id: string): Promise<Promotion | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('promotions')
    .select('*')
    .eq('id', id)
    .maybeSingle()

  handleError(error)

  return data
}

export async function createPromotion(input: PromotionInsert): Promise<Promotion> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('promotions')
    .insert({
      name: input.name,
      description: input.description ?? null,
      discount_type: input.discount_type,
      discount_value: input.discount_value,
      starts_at: input.starts_at ?? null,
      ends_at: input.ends_at ?? null,
      campaign_id: input.campaign_id ?? null,
      use_campaign_schedule: input.use_campaign_schedule ?? false,
    })
    .select('*')
    .single()

  handleError(error)

  return data
}

export async function updatePromotion(id: string, updates: PromotionUpdate): Promise<Promotion> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('promotions')
    .update(updates)
    .eq('id', id)
    .select('*')
    .single()

  handleError(error)

  return data
}

export async function setPromotionActive(id: string, active: boolean): Promise<Promotion> {
  return updatePromotion(id, { active })
}

// Re-sincroniza starts_at/ends_at de TODAS las promociones de una campaña
// que tengan use_campaign_schedule = TRUE, llamada desde
// campaigns_service.updateCampaign cada vez que cambian las fechas de la
// campaña. Las promociones de la misma campaña con el checkbox desmarcado
// (o sin campaña) nunca se tocan aquí — el filtro eq('use_campaign_schedule',
// true) es justamente lo que las excluye. startsAt/endsAt llegan NULL para
// campañas "normal" (sin fechas, ver Campaign en types/database.ts): sus
// promociones sincronizadas quedan sin caducidad, igual que promotions.
// starts_at/ends_at NULL ya significa "sin fecha" (ver PromotionForm.tsx).
export async function syncPromotionsToCampaignSchedule(
  campaignId: string,
  startsAt: string | null,
  endsAt: string | null
): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('promotions')
    .update({ starts_at: startsAt, ends_at: endsAt })
    .eq('campaign_id', campaignId)
    .eq('use_campaign_schedule', true)

  handleError(error)
}

// Apaga use_campaign_schedule para todas las promociones de una campaña
// justo antes de borrarla (ver campaigns_service.deleteCampaign). Sin esto,
// promotions.campaign_id quedaría en NULL (ON DELETE SET NULL) mientras
// use_campaign_schedule siguiera en TRUE — un estado incoherente ("sincroniza
// con una campaña que ya no tiene"), aunque inofensivo (syncPromotionsTo
// CampaignSchedule ya no encontraría ninguna fila que actualizar).
export async function clearCampaignScheduleForCampaign(campaignId: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase
    .from('promotions')
    .update({ use_campaign_schedule: false })
    .eq('campaign_id', campaignId)

  handleError(error)
}

// Borrado físico de la promoción. `promotion_products.promotion_id` tiene
// ON DELETE CASCADE (ver 20260726150000_checkout_database_refactor.sql), así
// que sus targets se eliminan solos — no hace falta limpieza manual aquí.
export async function deletePromotion(id: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('promotions').delete().eq('id', id)

  handleError(error)
}

// Objetivos de una promoción (productos directos + categorías completas),
// con el nombre ya resuelto para mostrar en el panel de admin.
export async function getPromotionTargets(promotionId: string): Promise<PromotionTargetView[]> {
  const supabase = await createClient()
  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('id, tshirt_id, cap_id, category_id, tag_id, gender_id, combo_id')
    .eq('promotion_id', promotionId)

  handleError(error)

  const rows = targets ?? []
  const tshirtIds = rows.filter((t) => t.tshirt_id).map((t) => t.tshirt_id as string)
  const capIds = rows.filter((t) => t.cap_id).map((t) => t.cap_id as string)
  const categoryIds = rows.filter((t) => t.category_id).map((t) => t.category_id as string)
  const tagIds = rows.filter((t) => t.tag_id).map((t) => t.tag_id as string)
  const genderIds = rows.filter((t) => t.gender_id).map((t) => t.gender_id as string)
  const comboIds = rows.filter((t) => t.combo_id).map((t) => t.combo_id as string)

  const [tshirtsResult, capsResult, categoriesResult, tagsResult, gendersResult, combosResult] = await Promise.all([
    tshirtIds.length
      ? supabase.from('tshirt').select('id, name, reference').in('id', tshirtIds)
      : Promise.resolve({ data: [], error: null }),
    capIds.length
      ? supabase.from('cap').select('id, name, reference').in('id', capIds)
      : Promise.resolve({ data: [], error: null }),
    categoryIds.length
      ? supabase.from('categories').select('id, name').in('id', categoryIds)
      : Promise.resolve({ data: [], error: null }),
    tagIds.length
      ? supabase.from('tags').select('id, name').in('id', tagIds)
      : Promise.resolve({ data: [], error: null }),
    genderIds.length
      ? supabase.from('genders').select('id, name').in('id', genderIds)
      : Promise.resolve({ data: [], error: null }),
    comboIds.length
      ? supabase.from('combo').select('id, name, reference').in('id', comboIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  handleError(tshirtsResult.error)
  handleError(capsResult.error)
  handleError(categoriesResult.error)
  handleError(tagsResult.error)
  handleError(gendersResult.error)
  handleError(combosResult.error)

  const tshirtById = new Map((tshirtsResult.data ?? []).map((t: { id: string; name: string; reference: string }) => [t.id, t]))
  const capById = new Map((capsResult.data ?? []).map((c: { id: string; name: string; reference: string }) => [c.id, c]))
  const categoryNames = new Map((categoriesResult.data ?? []).map((c: { id: string; name: string }) => [c.id, c.name]))
  const tagNames = new Map((tagsResult.data ?? []).map((t: { id: string; name: string }) => [t.id, t.name]))
  const genderNames = new Map((gendersResult.data ?? []).map((g: { id: string; name: string }) => [g.id, g.name]))
  const comboById = new Map((combosResult.data ?? []).map((c: { id: string; name: string; reference: string }) => [c.id, c]))

  return rows.map((row) => {
    if (row.tshirt_id) {
      const t = tshirtById.get(row.tshirt_id)
      return { id: row.id, type: 'tshirt' as const, refId: row.tshirt_id, name: t?.name ?? 'Camiseta eliminada', reference: t?.reference }
    }
    if (row.cap_id) {
      const c = capById.get(row.cap_id)
      return { id: row.id, type: 'cap' as const, refId: row.cap_id, name: c?.name ?? 'Gorra eliminada', reference: c?.reference }
    }
    if (row.category_id) {
      return { id: row.id, type: 'category' as const, refId: row.category_id, name: categoryNames.get(row.category_id) ?? 'Colección eliminada' }
    }
    if (row.tag_id) {
      return { id: row.id, type: 'tag' as const, refId: row.tag_id, name: tagNames.get(row.tag_id) ?? 'Etiqueta eliminada' }
    }
    if (row.combo_id) {
      return { id: row.id, type: 'combo' as const, refId: row.combo_id, name: comboById.get(row.combo_id)?.name ?? 'Combo eliminado', reference: comboById.get(row.combo_id)?.reference }
    }
    return { id: row.id, type: 'gender' as const, refId: row.gender_id as string, name: genderNames.get(row.gender_id as string) ?? 'Género eliminado' }
  })
}

// Mismo criterio que getPromotionTargets (targets + nombre resuelto), pero
// para VARIAS promociones a la vez — usado por /admin/promociones para
// resolver los targets de TODAS las promociones listadas en como máximo 6
// consultas en total (1 sobre promotion_products + hasta 5 de nombres) en
// vez de hasta 6 por promoción, mismo criterio "nunca una consulta por
// fila" que ya usa getActivePromotionsForProducts en este archivo.
export async function getPromotionTargetsForPromotions(promotionIds: string[]): Promise<Map<string, PromotionTargetView[]>> {
  const result = new Map<string, PromotionTargetView[]>()
  if (promotionIds.length === 0) return result

  const supabase = await createClient()
  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('id, promotion_id, tshirt_id, cap_id, category_id, tag_id, gender_id, combo_id')
    .in('promotion_id', promotionIds)

  handleError(error)

  const rows = targets ?? []
  const tshirtIds = rows.filter((t) => t.tshirt_id).map((t) => t.tshirt_id as string)
  const capIds = rows.filter((t) => t.cap_id).map((t) => t.cap_id as string)
  const categoryIds = rows.filter((t) => t.category_id).map((t) => t.category_id as string)
  const tagIds = rows.filter((t) => t.tag_id).map((t) => t.tag_id as string)
  const genderIds = rows.filter((t) => t.gender_id).map((t) => t.gender_id as string)
  const comboIds = rows.filter((t) => t.combo_id).map((t) => t.combo_id as string)

  const [tshirtsResult, capsResult, categoriesResult, tagsResult, gendersResult, combosResult] = await Promise.all([
    tshirtIds.length
      ? supabase.from('tshirt').select('id, name, reference').in('id', tshirtIds)
      : Promise.resolve({ data: [], error: null }),
    capIds.length
      ? supabase.from('cap').select('id, name, reference').in('id', capIds)
      : Promise.resolve({ data: [], error: null }),
    categoryIds.length
      ? supabase.from('categories').select('id, name').in('id', categoryIds)
      : Promise.resolve({ data: [], error: null }),
    tagIds.length
      ? supabase.from('tags').select('id, name').in('id', tagIds)
      : Promise.resolve({ data: [], error: null }),
    genderIds.length
      ? supabase.from('genders').select('id, name').in('id', genderIds)
      : Promise.resolve({ data: [], error: null }),
    comboIds.length
      ? supabase.from('combo').select('id, name, reference').in('id', comboIds)
      : Promise.resolve({ data: [], error: null }),
  ])

  handleError(tshirtsResult.error)
  handleError(capsResult.error)
  handleError(categoriesResult.error)
  handleError(tagsResult.error)
  handleError(gendersResult.error)
  handleError(combosResult.error)

  const tshirtById = new Map((tshirtsResult.data ?? []).map((t: { id: string; name: string; reference: string }) => [t.id, t]))
  const capById = new Map((capsResult.data ?? []).map((c: { id: string; name: string; reference: string }) => [c.id, c]))
  const categoryNames = new Map((categoriesResult.data ?? []).map((c: { id: string; name: string }) => [c.id, c.name]))
  const tagNames = new Map((tagsResult.data ?? []).map((t: { id: string; name: string }) => [t.id, t.name]))
  const genderNames = new Map((gendersResult.data ?? []).map((g: { id: string; name: string }) => [g.id, g.name]))
  const comboById = new Map((combosResult.data ?? []).map((c: { id: string; name: string; reference: string }) => [c.id, c]))

  for (const row of rows) {
    const tshirt = row.tshirt_id ? tshirtById.get(row.tshirt_id) : undefined
    const cap = row.cap_id ? capById.get(row.cap_id) : undefined
    const view: PromotionTargetView = row.tshirt_id
      ? { id: row.id, type: 'tshirt', refId: row.tshirt_id, name: tshirt?.name ?? 'Camiseta eliminada', reference: tshirt?.reference }
      : row.cap_id
        ? { id: row.id, type: 'cap', refId: row.cap_id, name: cap?.name ?? 'Gorra eliminada', reference: cap?.reference }
        : row.category_id
          ? { id: row.id, type: 'category', refId: row.category_id, name: categoryNames.get(row.category_id) ?? 'Colección eliminada' }
          : row.tag_id
            ? { id: row.id, type: 'tag', refId: row.tag_id, name: tagNames.get(row.tag_id) ?? 'Etiqueta eliminada' }
            : row.combo_id
              ? { id: row.id, type: 'combo', refId: row.combo_id, name: comboById.get(row.combo_id)?.name ?? 'Combo eliminado', reference: comboById.get(row.combo_id)?.reference }
              : { id: row.id, type: 'gender', refId: row.gender_id as string, name: genderNames.get(row.gender_id as string) ?? 'Género eliminado' }

    const promotionId = row.promotion_id as string
    result.set(promotionId, [...(result.get(promotionId) ?? []), view])
  }

  // Promociones sin ningún target todavía deben seguir en el Map con array
  // vacío (mismo resultado que getPromotionTargets para una promoción sin
  // filas) — sin esto, targetsByPromotion[id] sería undefined en vez de []
  // para una promoción recién creada.
  for (const promotionId of promotionIds) {
    if (!result.has(promotionId)) result.set(promotionId, [])
  }

  return result
}

async function assertPromotionExists(promotionId: string): Promise<void> {
  const promotion = await getPromotion(promotionId)
  if (!promotion) throw new AppError('La promoción ya no existe', 'PROMOTION_NOT_FOUND')
}

export async function applyPromotionToTshirt(promotionId: string, tshirtId: string): Promise<void> {
  await assertPromotionExists(promotionId)

  const supabase = await createClient()
  const { error } = await supabase
    .from('promotion_products')
    .insert({ promotion_id: promotionId, tshirt_id: tshirtId })

  if (error?.code === '23505') {
    throw new AppError('Esta promoción ya está aplicada a esta camiseta', 'PROMOTION_ALREADY_APPLIED')
  }
  handleError(error)
}

// Mismo criterio que applyPromotionToTshirt, pero para un Combo — targeting
// directo únicamente (ver 20260830010000_combo_promotion_targets.sql).
export async function applyPromotionToCombo(promotionId: string, comboId: string): Promise<void> {
  await assertPromotionExists(promotionId)

  const supabase = await createClient()
  const { error } = await supabase
    .from('promotion_products')
    .insert({ promotion_id: promotionId, combo_id: comboId })

  if (error?.code === '23505') {
    throw new AppError('Esta promoción ya está aplicada a este combo', 'PROMOTION_ALREADY_APPLIED')
  }
  handleError(error)
}

// "Aplicar a Gorra": mismo criterio que applyPromotionToTshirt — targeting
// directo por cap_id (ver 20261003000000_promotion_targets_cap_and_all_flags.sql).
export async function applyPromotionToCap(promotionId: string, capId: string): Promise<void> {
  await assertPromotionExists(promotionId)

  const supabase = await createClient()
  const { error } = await supabase
    .from('promotion_products')
    .insert({ promotion_id: promotionId, cap_id: capId })

  if (error?.code === '23505') {
    throw new AppError('Esta promoción ya está aplicada a esta gorra', 'PROMOTION_ALREADY_APPLIED')
  }
  handleError(error)
}

// Borra TODAS las filas de un tipo de objetivo puntual (tshirt_id / cap_id /
// combo_id) de una promoción — usado al activar "Aplicar a todas las
// camisetas/gorras/combos" (la selección manual y la bandera "todas" nunca
// coexisten, ver setPromotionApplyAllFlags) y al reconciliar el editor
// staged.
export async function removePromotionTargetsOfType(promotionId: string, type: 'tshirt' | 'cap' | 'combo'): Promise<void> {
  const supabase = await createClient()
  const column = type === 'tshirt' ? 'tshirt_id' : type === 'cap' ? 'cap_id' : 'combo_id'
  const { error } = await supabase
    .from('promotion_products')
    .delete()
    .eq('promotion_id', promotionId)
    .not(column, 'is', null)

  handleError(error)
}

// Activa/desactiva las banderas "Aplicar a todas las camisetas / gorras /
// combos". Al ACTIVAR una bandera se vacía la selección manual de ese tipo
// para esa promoción — nunca quedan una bandera "todas" y filas
// tshirt_id/cap_id/combo_id del mismo tipo a la vez (evita el estado
// ambiguo del punto 11 de la tarea).
export async function setPromotionApplyAllFlags(
  promotionId: string,
  flags: { allTshirts?: boolean; allCaps?: boolean; allCombos?: boolean }
): Promise<void> {
  await assertPromotionExists(promotionId)

  const updates: PromotionUpdate = {}
  if (flags.allTshirts !== undefined) updates.applies_to_all_tshirts = flags.allTshirts
  if (flags.allCaps !== undefined) updates.applies_to_all_caps = flags.allCaps
  if (flags.allCombos !== undefined) updates.applies_to_all_combos = flags.allCombos
  if (Object.keys(updates).length === 0) return

  await updatePromotion(promotionId, updates)

  if (flags.allTshirts === true) await removePromotionTargetsOfType(promotionId, 'tshirt')
  if (flags.allCaps === true) await removePromotionTargetsOfType(promotionId, 'cap')
  if (flags.allCombos === true) await removePromotionTargetsOfType(promotionId, 'combo')
}

// Aplica una promoción a una o varias categorías/etiquetas de una sola vez
// (ver ChipMultiSelect en PromotionTargetPicker) con un único INSERT — el
// picker solo ofrece categorías/etiquetas aún no aplicadas, así que no
// debería haber duplicados en uso normal.
export async function applyPromotionToCategories(promotionId: string, categoryIds: string[]): Promise<void> {
  if (categoryIds.length === 0) return
  await assertPromotionExists(promotionId)

  const supabase = await createClient()
  const { error } = await supabase
    .from('promotion_products')
    .insert(categoryIds.map((categoryId) => ({ promotion_id: promotionId, category_id: categoryId })))

  if (error?.code === '23505') {
    throw new AppError('Alguna de estas colecciones ya tenía la promoción aplicada', 'PROMOTION_ALREADY_APPLIED')
  }
  handleError(error)
}

export async function applyPromotionToTags(promotionId: string, tagIds: string[]): Promise<void> {
  if (tagIds.length === 0) return
  await assertPromotionExists(promotionId)

  const supabase = await createClient()
  const { error } = await supabase
    .from('promotion_products')
    .insert(tagIds.map((tagId) => ({ promotion_id: promotionId, tag_id: tagId })))

  if (error?.code === '23505') {
    throw new AppError('Alguna de estas etiquetas ya tenía la promoción aplicada', 'PROMOTION_ALREADY_APPLIED')
  }
  handleError(error)
}

// Aplica una promoción a uno o varios géneros a la vez (ej. "Hombre" y
// "Mujer" juntos), mismo patrón que applyPromotionToCategories/Tags.
export async function applyPromotionToGenders(promotionId: string, genderIds: string[]): Promise<void> {
  if (genderIds.length === 0) return
  await assertPromotionExists(promotionId)

  const supabase = await createClient()
  const { error } = await supabase
    .from('promotion_products')
    .insert(genderIds.map((genderId) => ({ promotion_id: promotionId, gender_id: genderId })))

  if (error?.code === '23505') {
    throw new AppError('Alguno de estos géneros ya tenía la promoción aplicada', 'PROMOTION_ALREADY_APPLIED')
  }
  handleError(error)
}

export async function removePromotionTarget(targetId: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('promotion_products').delete().eq('id', targetId)

  handleError(error)
}

// Promociones que aplican a una camiseta, directas o heredadas de
// CUALQUIERA de sus categorías/etiquetas (unión/OR — una camiseta con 2
// categorías hereda el descuento aunque solo una de ellas esté en
// promoción), usadas en la ficha de producto del admin.
export async function getPromotionsForTshirt(
  tshirtId: string,
  categoryIds: string[],
  tagIds: string[] = [],
  genderIds: string[] = []
): Promise<PromotionForTshirt[]> {
  const supabase = await createClient()
  const orParts = [`tshirt_id.eq.${tshirtId}`]
  if (categoryIds.length > 0) orParts.push(`category_id.in.(${categoryIds.join(',')})`)
  if (tagIds.length > 0) orParts.push(`tag_id.in.(${tagIds.join(',')})`)
  if (genderIds.length > 0) orParts.push(`gender_id.in.(${genderIds.join(',')})`)

  const { data, error } = await supabase
    .from('promotion_products')
    .select('id, tshirt_id, category_id, tag_id, gender_id, promotions(*)')
    .or(orParts.join(','))

  handleError(error)

  const rows = data ?? []
  const categoryIdsToResolve = rows.filter((row) => row.category_id).map((row) => row.category_id as string)
  const tagIdsToResolve = rows.filter((row) => row.tag_id).map((row) => row.tag_id as string)
  const genderIdsToResolve = rows.filter((row) => row.gender_id).map((row) => row.gender_id as string)

  const [categoriesResult, tagsResult, gendersResult] = await Promise.all([
    categoryIdsToResolve.length
      ? supabase.from('categories').select('id, name').in('id', categoryIdsToResolve)
      : Promise.resolve({ data: [], error: null }),
    tagIdsToResolve.length
      ? supabase.from('tags').select('id, name').in('id', tagIdsToResolve)
      : Promise.resolve({ data: [], error: null }),
    genderIdsToResolve.length
      ? supabase.from('genders').select('id, name').in('id', genderIdsToResolve)
      : Promise.resolve({ data: [], error: null }),
  ])

  handleError(categoriesResult.error)
  handleError(tagsResult.error)
  handleError(gendersResult.error)

  const categoryNames = new Map((categoriesResult.data ?? []).map((c: { id: string; name: string }) => [c.id, c.name]))
  const tagNames = new Map((tagsResult.data ?? []).map((t: { id: string; name: string }) => [t.id, t.name]))
  const genderNames = new Map((gendersResult.data ?? []).map((g: { id: string; name: string }) => [g.id, g.name]))

  return rows.map((row) => {
    const promotion = row.promotions as unknown as Promotion
    const source = row.tshirt_id
      ? ('product' as const)
      : row.category_id
        ? ('category' as const)
        : row.tag_id
          ? ('tag' as const)
          : ('gender' as const)
    const sourceName =
      source === 'category'
        ? categoryNames.get(row.category_id as string)
        : source === 'tag'
          ? tagNames.get(row.tag_id as string)
          : source === 'gender'
            ? genderNames.get(row.gender_id as string)
            : undefined

    return {
      ...promotion,
      targetId: row.id as string,
      source,
      sourceName,
      inEffect: isPromotionInEffect(promotion),
    }
  })
}

// Promociones que aplican directamente a un Combo — a diferencia de
// getPromotionsForTshirt, sin herencia por colección/etiqueta/género (ver
// 20260830010000_combo_promotion_targets.sql: Combos solo recibe targeting
// directo), así que `source` es siempre 'product'. Usada en
// ComboPromotionsPanel (ficha de Combo del admin).
export async function getPromotionsForCombo(comboId: string): Promise<PromotionForCombo[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('promotion_products')
    .select('id, combo_id, promotions(*)')
    .eq('combo_id', comboId)

  handleError(error)

  return (data ?? []).map((row) => {
    const promotion = row.promotions as unknown as Promotion
    return {
      ...promotion,
      targetId: row.id as string,
      source: 'product' as const,
      inEffect: isPromotionInEffect(promotion),
    }
  })
}

// Camisetas cubiertas por al menos una promoción vigente ahora mismo
// (directa o heredada de su categoría). Se deduplica en un Set para no
// contar/filtrar dos veces una camiseta cubierta por más de una promoción a
// la vez. Reutilizado por el conteo "en Sale" del dashboard y por el filtro
// "en Sale" del listado de admin.
export async function getTshirtIdsOnSale(): Promise<Set<string>> {
  const promotions = await getPromotions()
  const inEffect = promotions.filter((p) => isPromotionInEffect(p))
  if (inEffect.length === 0) return new Set()
  const inEffectIds = inEffect.map((p) => p.id)

  const supabase = await createClient()

  // "Aplicar a todas las camisetas": si alguna promoción vigente la tiene
  // activa, TODAS las camisetas están en Sale — no hace falta resolver
  // targets puntuales.
  if (inEffect.some((p) => p.applies_to_all_tshirts)) {
    const { data, error } = await supabase.from('tshirt').select('id')
    handleError(error)
    return new Set((data ?? []).map((row) => row.id as string))
  }

  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('tshirt_id, category_id, tag_id, gender_id')
    .in('promotion_id', inEffectIds)

  handleError(error)

  const tshirtIds = new Set<string>()
  const categoryIds: string[] = []
  const tagIds: string[] = []
  const genderIds: string[] = []

  for (const target of targets ?? []) {
    if (target.tshirt_id) tshirtIds.add(target.tshirt_id)
    else if (target.category_id) categoryIds.push(target.category_id)
    else if (target.tag_id) tagIds.push(target.tag_id)
    else if (target.gender_id) genderIds.push(target.gender_id)
  }

  if (categoryIds.length > 0) {
    const { data: categoryTshirts, error: categoryError } = await supabase
      .from('tshirt_categories')
      .select('tshirt_id')
      .in('category_id', categoryIds)

    handleError(categoryError)

    for (const row of categoryTshirts ?? []) tshirtIds.add(row.tshirt_id)
  }

  if (tagIds.length > 0) {
    const { data: tagTshirts, error: tagError } = await supabase
      .from('tshirt_tags')
      .select('tshirt_id')
      .in('tag_id', tagIds)

    handleError(tagError)

    for (const row of tagTshirts ?? []) tshirtIds.add(row.tshirt_id)
  }

  if (genderIds.length > 0) {
    const { data: genderTshirts, error: genderError } = await supabase
      .from('tshirt_genders')
      .select('tshirt_id')
      .in('gender_id', genderIds)

    handleError(genderError)

    for (const row of genderTshirts ?? []) tshirtIds.add(row.tshirt_id)
  }

  return tshirtIds
}

export async function countTshirtsOnSale(): Promise<number> {
  const ids = await getTshirtIdsOnSale()
  return ids.size
}

// Resuelve, para un lote de productos (típicamente una página de listado),
// qué promociones vigentes le aplican a cada uno (directas o heredadas de
// CUALQUIERA de sus categorías — unión/OR, deduplicada por id de promoción).
// Igual que getTshirtIdsOnSale(), esto es como máximo 2 queries en total sin
// importar cuántos productos traiga `items` — nunca una consulta por
// producto (evita N+1 en las páginas de género/home/sale).
export async function getActivePromotionsForProducts(
  items: { id: string; categoryIds: string[]; tagIds?: string[]; genderIds?: string[] }[]
): Promise<Map<string, Promotion[]>> {
  const result = new Map<string, Promotion[]>()
  if (items.length === 0) return result

  const promotions = await getPromotions()
  const inEffect = promotions.filter((p) => isPromotionInEffect(p))
  if (inEffect.length === 0) return result

  const supabase = await createClient()
  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('promotion_id, tshirt_id, category_id, tag_id, gender_id')
    .in('promotion_id', inEffect.map((p) => p.id))

  handleError(error)

  const promotionById = new Map(inEffect.map((p) => [p.id, p]))
  // "Aplicar a todas las camisetas": vigentes que aplican a CUALQUIER
  // camiseta, sin fila en promotion_products.
  const allTshirtPromotions = inEffect.filter((p) => p.applies_to_all_tshirts)
  const categoryPromotions = new Map<string, Promotion[]>()
  const tagPromotions = new Map<string, Promotion[]>()
  const genderPromotions = new Map<string, Promotion[]>()
  const tshirtPromotions = new Map<string, Promotion[]>()

  for (const target of targets ?? []) {
    const promotion = promotionById.get(target.promotion_id)
    if (!promotion) continue

    if (target.tshirt_id) {
      const list = tshirtPromotions.get(target.tshirt_id) ?? []
      list.push(promotion)
      tshirtPromotions.set(target.tshirt_id, list)
    } else if (target.category_id) {
      const list = categoryPromotions.get(target.category_id) ?? []
      list.push(promotion)
      categoryPromotions.set(target.category_id, list)
    } else if (target.tag_id) {
      const list = tagPromotions.get(target.tag_id) ?? []
      list.push(promotion)
      tagPromotions.set(target.tag_id, list)
    } else if (target.gender_id) {
      const list = genderPromotions.get(target.gender_id) ?? []
      list.push(promotion)
      genderPromotions.set(target.gender_id, list)
    }
  }

  for (const item of items) {
    const direct = tshirtPromotions.get(item.id) ?? []
    const inheritedFromCategories = item.categoryIds.flatMap((categoryId) => categoryPromotions.get(categoryId) ?? [])
    const inheritedFromTags = (item.tagIds ?? []).flatMap((tagId) => tagPromotions.get(tagId) ?? [])
    const inheritedFromGenders = (item.genderIds ?? []).flatMap((genderId) => genderPromotions.get(genderId) ?? [])

    const combinedById = new Map<string, Promotion>()
    for (const promotion of [
      ...direct,
      ...inheritedFromCategories,
      ...inheritedFromTags,
      ...inheritedFromGenders,
      ...allTshirtPromotions,
    ]) {
      combinedById.set(promotion.id, promotion)
    }

    if (combinedById.size > 0) result.set(item.id, Array.from(combinedById.values()))
  }

  return result
}

// Gorras en Sale ahora mismo: targets directos por cap_id + banderas
// applies_to_all_caps. A diferencia de camisetas, SIN herencia por
// colección/etiqueta/género (ver 20261003000000_promotion_targets_cap_and_all_flags.sql).
export async function getCapIdsOnSale(): Promise<Set<string>> {
  const promotions = await getPromotions()
  const inEffect = promotions.filter((p) => isPromotionInEffect(p))
  if (inEffect.length === 0) return new Set()

  const supabase = await createClient()

  if (inEffect.some((p) => p.applies_to_all_caps)) {
    const { data, error } = await supabase.from('cap').select('id')
    handleError(error)
    return new Set((data ?? []).map((row) => row.id as string))
  }

  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('cap_id')
    .in('promotion_id', inEffect.map((p) => p.id))
    .not('cap_id', 'is', null)

  handleError(error)

  return new Set((targets ?? []).map((t) => t.cap_id as string))
}

export async function countCapsOnSale(): Promise<number> {
  const ids = await getCapIdsOnSale()
  return ids.size
}

// Equivalente a getActivePromotionsForProducts para Gorras: por cap_id
// directo + applies_to_all_caps. Como máximo 2 queries en total, sin N+1.
export async function getActivePromotionsForCaps(capIds: string[]): Promise<Map<string, Promotion[]>> {
  const result = new Map<string, Promotion[]>()
  if (capIds.length === 0) return result

  const promotions = await getPromotions()
  const inEffect = promotions.filter((p) => isPromotionInEffect(p))
  if (inEffect.length === 0) return result

  const allCapsPromotions = inEffect.filter((p) => p.applies_to_all_caps)

  const supabase = await createClient()
  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('promotion_id, cap_id')
    .in('promotion_id', inEffect.map((p) => p.id))
    .in('cap_id', capIds)

  handleError(error)

  const promotionById = new Map(inEffect.map((p) => [p.id, p]))
  const directByCapId = new Map<string, Promotion[]>()
  for (const target of targets ?? []) {
    if (!target.cap_id) continue
    const promotion = promotionById.get(target.promotion_id)
    if (!promotion) continue
    const list = directByCapId.get(target.cap_id) ?? []
    list.push(promotion)
    directByCapId.set(target.cap_id, list)
  }

  for (const capId of capIds) {
    const combinedById = new Map<string, Promotion>()
    for (const promotion of [...(directByCapId.get(capId) ?? []), ...allCapsPromotions]) {
      combinedById.set(promotion.id, promotion)
    }
    if (combinedById.size > 0) result.set(capId, Array.from(combinedById.values()))
  }

  return result
}

// Combos en Sale ahora mismo: targets directos por combo_id + bandera
// applies_to_all_combos (mismo criterio que applies_to_all_tshirts/
// applies_to_all_caps, ver 20261016000000_promotion_all_combos_flag.sql).
// SIN herencia por colección/etiqueta/género — Combos nunca tuvo eso (ver
// 20260830010000_combo_promotion_targets.sql). Mismo criterio "vigente
// ahora" (isPromotionInEffect) que getTshirtIdsOnSale / getCapIdsOnSale.
// Deduplicado en un Set.
export async function getComboIdsOnSale(): Promise<Set<string>> {
  const promotions = await getPromotions()
  const inEffect = promotions.filter((p) => isPromotionInEffect(p))
  if (inEffect.length === 0) return new Set()

  const supabase = await createClient()

  // "Aplicar a todos los combos": si alguna promoción vigente la tiene
  // activa, TODOS los combos están en Sale — no hace falta resolver targets
  // puntuales (mismo patrón que getTshirtIdsOnSale/getCapIdsOnSale).
  if (inEffect.some((p) => p.applies_to_all_combos)) {
    const { data, error } = await supabase.from('combo').select('id')
    handleError(error)
    return new Set((data ?? []).map((row) => row.id as string))
  }

  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('combo_id')
    .in('promotion_id', inEffect.map((p) => p.id))
    .not('combo_id', 'is', null)

  handleError(error)

  return new Set((targets ?? []).map((t) => t.combo_id as string))
}

export async function countCombosOnSale(): Promise<number> {
  const ids = await getComboIdsOnSale()
  return ids.size
}

// Cantidad de promociones VIGENTES ahora mismo (flag `active` + dentro de su
// ventana starts_at/ends_at), con el MISMO criterio isPromotionInEffect que
// ya usa el resto del proyecto — no una lógica paralela. Reutiliza
// getPromotions() (cacheada por request). Alimenta el "Promociones activas"
// del resumen administrativo del Dashboard.
export async function countActivePromotions(): Promise<number> {
  const promotions = await getPromotions()
  return promotions.filter((promotion) => isPromotionInEffect(promotion)).length
}

// Equivalente a getActivePromotionsForCaps para Combos: resuelve qué
// promociones vigentes le aplican a cada combo de `comboIds`, por combo_id
// directo + bandera applies_to_all_combos (sin herencia — Combos nunca tuvo
// eso). Como máximo 2 queries en total sin importar cuántos combos traiga
// `comboIds` — nunca una consulta por combo.
export async function getActivePromotionsForCombos(comboIds: string[]): Promise<Map<string, Promotion[]>> {
  const result = new Map<string, Promotion[]>()
  if (comboIds.length === 0) return result

  const promotions = await getPromotions()
  const inEffect = promotions.filter((p) => isPromotionInEffect(p))
  if (inEffect.length === 0) return result

  const allCombosPromotions = inEffect.filter((p) => p.applies_to_all_combos)

  const supabase = await createClient()
  const { data: targets, error } = await supabase
    .from('promotion_products')
    .select('promotion_id, combo_id')
    .in('promotion_id', inEffect.map((p) => p.id))
    .in('combo_id', comboIds)

  handleError(error)

  const promotionById = new Map(inEffect.map((p) => [p.id, p]))
  const directByComboId = new Map<string, Promotion[]>()
  for (const target of targets ?? []) {
    if (!target.combo_id) continue
    const promotion = promotionById.get(target.promotion_id)
    if (!promotion) continue
    const list = directByComboId.get(target.combo_id) ?? []
    list.push(promotion)
    directByComboId.set(target.combo_id, list)
  }

  for (const comboId of comboIds) {
    const combinedById = new Map<string, Promotion>()
    for (const promotion of [...(directByComboId.get(comboId) ?? []), ...allCombosPromotions]) {
      combinedById.set(promotion.id, promotion)
    }
    if (combinedById.size > 0) result.set(comboId, Array.from(combinedById.values()))
  }

  return result
}
