'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import type { Promotion, PromotionDiscountType } from '@/types/database'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { bogotaDatetimeLocalToISOString } from '@/lib/utils/bogota_time'
import { createClient } from '@/lib/supabase/server'
import { getTshirtByReference } from '@/lib/services/tshirts_service'
import { getCapByReference } from '@/lib/services/caps_service'
import { getComboByReference } from '@/lib/services/combos_service'
import {
  createPromotion,
  updatePromotion,
  setPromotionActive,
  deletePromotion,
  applyPromotionToTshirt,
  applyPromotionToCap,
  applyPromotionToCombo,
  applyPromotionToCategories,
  applyPromotionToTags,
  applyPromotionToGenders,
  removePromotionTarget,
  setPromotionApplyAllFlags,
  getActivePromotionsForProducts,
  getActivePromotionsForCaps,
  getActivePromotionsForCombos,
} from '@/lib/services/promotions_service'
import { updateNewsletterDiscountPercentage } from '@/lib/services/newsletter_settings_service'

const DISCOUNT_TYPES: PromotionDiscountType[] = ['percentage', 'fixed_amount', 'free_shipping']

function isDiscountType(value: string): value is PromotionDiscountType {
  return DISCOUNT_TYPES.includes(value as PromotionDiscountType)
}

export async function createPromotionAction(_prevState: ActionState, formData: FormData): Promise<ActionState & { id?: string }> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const description = (formData.get('description') as string | null)?.trim() ?? ''
    const discountType = (formData.get('discount_type') as string | null) ?? ''
    const discountValueRaw = formData.get('discount_value') as string | null
    const startsAt = formData.get('starts_at') as string | null
    const endsAt = formData.get('ends_at') as string | null
    const campaignId = (formData.get('campaign_id') as string | null) || null
    const useCampaignSchedule = formData.get('use_campaign_schedule') === 'true' && Boolean(campaignId)

    if (!name) return { error: 'El nombre es requerido' }
    if (!isDiscountType(discountType)) return { error: 'Selecciona un tipo de descuento válido' }

    const discountValue = Number(discountValueRaw)
    if (!discountValueRaw || Number.isNaN(discountValue) || discountValue < 0) {
      return { error: 'El valor del descuento debe ser un número válido' }
    }
    if (discountType === 'percentage' && discountValue > 100) {
      return { error: 'Un descuento porcentual no puede superar 100' }
    }

    const promotion = await createPromotion({
      name,
      description: description || null,
      discount_type: discountType,
      discount_value: discountValue,
      starts_at: bogotaDatetimeLocalToISOString(startsAt),
      ends_at: bogotaDatetimeLocalToISOString(endsAt),
      campaign_id: campaignId,
      use_campaign_schedule: useCampaignSchedule,
    })

    revalidatePath('/admin/promociones')
    revalidatePath('/admin/campanas')
    revalidatePath('/admin')
    revalidateStorefront()

    return { success: 'Promoción creada', id: promotion.id }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la promoción') }
  }
}

export async function updatePromotionAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador de la promoción' }

    const updates: {
      name?: string
      description?: string | null
      discount_type?: PromotionDiscountType
      discount_value?: number
      starts_at?: string | null
      ends_at?: string | null
      campaign_id?: string | null
      use_campaign_schedule?: boolean
    } = {}

    if (formData.has('name')) {
      const name = (formData.get('name') as string).trim()
      if (!name) return { error: 'El nombre es requerido' }
      updates.name = name
    }

    if (formData.has('description')) {
      updates.description = (formData.get('description') as string).trim() || null
    }

    if (formData.has('discount_type')) {
      const discountType = formData.get('discount_type') as string
      if (!isDiscountType(discountType)) return { error: 'Selecciona un tipo de descuento válido' }
      updates.discount_type = discountType
    }

    if (formData.has('discount_value')) {
      const discountValue = Number(formData.get('discount_value'))
      if (Number.isNaN(discountValue) || discountValue < 0) {
        return { error: 'El valor del descuento debe ser un número válido' }
      }
      updates.discount_value = discountValue
    }

    if (formData.has('starts_at')) {
      updates.starts_at = bogotaDatetimeLocalToISOString(formData.get('starts_at') as string)
    }

    if (formData.has('ends_at')) {
      updates.ends_at = bogotaDatetimeLocalToISOString(formData.get('ends_at') as string)
    }

    if (formData.has('campaign_id')) {
      updates.campaign_id = (formData.get('campaign_id') as string) || null
    }

    if (formData.has('use_campaign_schedule')) {
      updates.use_campaign_schedule = formData.get('use_campaign_schedule') === 'true'
    }

    // Nunca dejar use_campaign_schedule = true sin campaña: si esta edición
    // quita la campaña, el checkbox se apaga aunque el cliente no lo haya
    // enviado explícitamente en falso.
    if (updates.campaign_id === null) {
      updates.use_campaign_schedule = false
    }

    if (Object.keys(updates).length === 0) {
      return { success: 'No hay cambios para guardar' }
    }

    await updatePromotion(id, updates)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin/campanas')
    revalidatePath('/admin')
    revalidateStorefront()

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

export async function togglePromotionActiveAction(id: string, active: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setPromotionActive(id, active)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la promoción') }
  }
}

export async function deletePromotionAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deletePromotion(id)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la promoción') }
  }
}

export async function applyPromotionToTshirtAction(promotionId: string, tshirtId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await applyPromotionToTshirt(promotionId, tshirtId)

    revalidatePath('/admin/promociones')
    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al aplicar la promoción') }
  }
}

export type ResolvedPromotionProduct = {
  id: string
  name: string
  reference: string
  imageUrl: string | null
  // Precio base/normal del producto (tshirt.price / cap.price / combo.price —
  // fuente oficial, nunca recalculado). La card de confirmación calcula
  // "precio nuevo" y "descuento" con computeDiscountedPrice sobre este valor.
  price: number
}

// Resuelve una referencia (MDC-/MDCG-/COMBO-MDC-) contra el producto real
// para los flujos "Aplicar a Camiseta / Gorra / Combo" del editor de
// promociones — reutiliza getTshirtByReference/getCapByReference/
// getComboByReference (mismo mecanismo case-insensitive) + la imagen
// principal y el precio base para la card de confirmación. null = no existe
// o no corresponde al tipo pedido.
export async function resolvePromotionProductAction(
  reference: string,
  productType: 'tshirt' | 'cap' | 'combo'
): Promise<ResolvedPromotionProduct | null> {
  await requireAdmin()

  if (!reference.trim()) return null

  const supabase = await createClient()

  if (productType === 'tshirt') {
    const product = await getTshirtByReference(reference)
    if (!product) return null
    const { data: image } = await supabase
      .from('image')
      .select('url')
      .eq('tshirt_id', product.id)
      .order('sequence', { ascending: true })
      .limit(1)
      .maybeSingle()
    return { id: product.id, name: product.name, reference: product.reference, imageUrl: image?.url ?? null, price: product.price }
  }

  if (productType === 'cap') {
    const product = await getCapByReference(reference)
    if (!product) return null
    const { data: image } = await supabase
      .from('cap_images')
      .select('url')
      .eq('cap_id', product.id)
      .order('sequence', { ascending: true })
      .limit(1)
      .maybeSingle()
    return { id: product.id, name: product.name, reference: product.reference, imageUrl: image?.url ?? null, price: product.price }
  }

  const combo = await getComboByReference(reference)
  if (!combo) return null
  const { data: image } = await supabase
    .from('combo_images')
    .select('url')
    .eq('combo_id', combo.id)
    .order('sequence', { ascending: true })
    .limit(1)
    .maybeSingle()
  return { id: combo.id, name: combo.name, reference: combo.reference, imageUrl: image?.url ?? null, price: combo.price }
}

export type ExistingProductPromotion = {
  id: string
  name: string
  discountType: PromotionDiscountType
  discountValue: number
}

// Aviso informativo del editor de Promociones (ver "Aviso de promociones
// existentes"): dado un producto ya resuelto por referencia, devuelve las
// promociones que YA lo afectan y están vigentes AHORA MISMO. NO decide nada
// ni cambia ningún cálculo — solo hace visible lo que ya ocurre.
//
// Reutiliza la MISMA fuente de verdad que la tienda y el checkout para
// resolver "qué promociones aplican a este producto":
//   * camiseta -> getActivePromotionsForProducts (directas + herencia
//                 colección/etiqueta/género + applies_to_all_tshirts).
//   * gorra    -> getActivePromotionsForCaps (cap_id directo + applies_to_all_caps).
//   * combo    -> getActivePromotionsForCombos (combo_id directo).
// No hay lógica paralela de prioridad/vigencia acá.
//
// `excludePromotionId`: en modo edición, la propia promoción que se está
// editando no cuenta como "otra promoción" (el aviso es sobre promociones
// distintas). Las consultas de tablas puente son best-effort: si fallan, el
// aviso simplemente sale menos completo — nunca rompe el buscador.
export async function resolveExistingProductPromotionsAction(
  productId: string,
  productType: 'tshirt' | 'cap' | 'combo',
  excludePromotionId?: string
): Promise<ExistingProductPromotion[]> {
  await requireAdmin()

  if (!productId) return []

  let promotions: Promotion[] = []

  if (productType === 'tshirt') {
    const supabase = await createClient()
    const [cats, tags, genders] = await Promise.all([
      supabase.from('tshirt_categories').select('category_id').eq('tshirt_id', productId),
      supabase.from('tshirt_tags').select('tag_id').eq('tshirt_id', productId),
      supabase.from('tshirt_genders').select('gender_id').eq('tshirt_id', productId),
    ])
    const byProduct = await getActivePromotionsForProducts([
      {
        id: productId,
        categoryIds: (cats.data ?? []).map((r) => r.category_id as string),
        tagIds: (tags.data ?? []).map((r) => r.tag_id as string),
        genderIds: (genders.data ?? []).map((r) => r.gender_id as string),
      },
    ])
    promotions = byProduct.get(productId) ?? []
  } else if (productType === 'cap') {
    promotions = (await getActivePromotionsForCaps([productId])).get(productId) ?? []
  } else {
    promotions = (await getActivePromotionsForCombos([productId])).get(productId) ?? []
  }

  return promotions
    .filter((p) => p.id !== excludePromotionId)
    .map((p) => ({
      id: p.id,
      name: p.name,
      discountType: p.discount_type,
      discountValue: p.discount_value,
    }))
}

export async function applyPromotionToCapAction(promotionId: string, capId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await applyPromotionToCap(promotionId, capId)

    revalidatePath('/admin/promociones')
    revalidatePath(`/admin/gorras/${capId}`)
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al aplicar la promoción') }
  }
}

export async function setPromotionApplyAllFlagsAction(
  promotionId: string,
  flags: { allTshirts?: boolean; allCaps?: boolean; allCombos?: boolean }
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setPromotionApplyAllFlags(promotionId, flags)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la aplicación de la promoción') }
  }
}

export async function applyPromotionToComboAction(promotionId: string, comboId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await applyPromotionToCombo(promotionId, comboId)

    revalidatePath('/admin/promociones')
    revalidatePath(`/admin/combos/${comboId}`)
    revalidatePath('/admin')

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al aplicar la promoción') }
  }
}

export async function applyPromotionToCategoriesAction(promotionId: string, categoryIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await applyPromotionToCategories(promotionId, categoryIds)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin/camisetas')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al aplicar la promoción') }
  }
}

export async function applyPromotionToTagsAction(promotionId: string, tagIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await applyPromotionToTags(promotionId, tagIds)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin/camisetas')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al aplicar la promoción') }
  }
}

export async function applyPromotionToGendersAction(promotionId: string, genderIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await applyPromotionToGenders(promotionId, genderIds)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin/camisetas')
    revalidatePath('/admin')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al aplicar la promoción') }
  }
}

// Admin -> Promociones -> Newsletter (ver requisitos 6-11 de la tarea):
// único punto de escritura de newsletter_settings.discount_percentage.
// requireAdmin() primero, igual que cualquier otra mutación de este
// archivo — la policy RLS "admin manages newsletter settings"
// (public.is_admin(), ver 20260821000000_newsletter_first_purchase_discount.sql)
// es la guarda real en base de datos, esta es la guarda de la capa de
// aplicación; ninguna reemplaza a la otra.
export async function updateNewsletterDiscountAction(_prevState: ActionState, formData: FormData): Promise<ActionState & { percentage?: number }> {
  try {
    await requireAdmin()

    const raw = ((formData.get('discount_percentage') as string | null) ?? '').trim()

    // Entero estricto (sin decimales, sin signo, sin espacios): /^\d+$/
    // rechaza vacío, texto, negativos y decimales de una sola vez, antes
    // de siquiera convertir a número — Number('') o Number(' ') no lanzan
    // pero tampoco son el error "vacío"/"texto" que se le quiere mostrar
    // al admin.
    if (!raw || !/^\d+$/.test(raw)) {
      return { error: 'El porcentaje debe ser un número entero, sin decimales ni signos' }
    }

    const percentage = Number(raw)
    if (percentage < 1 || percentage > 100) {
      return { error: 'El porcentaje debe estar entre 1% y 100%' }
    }

    const saved = await updateNewsletterDiscountPercentage(percentage)

    revalidatePath('/admin/promociones')
    revalidateStorefront()

    return { success: 'Descuento del Newsletter actualizado', percentage: saved }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar el descuento del Newsletter') }
  }
}

export async function removePromotionTargetAction(targetId: string, tshirtId?: string, comboId?: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await removePromotionTarget(targetId)

    revalidatePath('/admin/promociones')
    revalidatePath('/admin')
    revalidateStorefront()
    if (tshirtId) revalidatePath(`/admin/camisetas/${tshirtId}`)
    if (comboId) revalidatePath(`/admin/combos/${comboId}`)

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al quitar la promoción') }
  }
}
