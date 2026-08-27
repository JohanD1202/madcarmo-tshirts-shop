'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { type ActionState, errorMessage } from './action_state'
import type { AdminDiscountCode } from '@/types/database'
import {
  listDiscountCodes,
  createDiscountCode,
  updateDiscountCode,
  setDiscountCodeActive,
  deleteDiscountCode,
  MIN_DISCOUNT_PERCENTAGE,
  MAX_DISCOUNT_PERCENTAGE,
} from '@/lib/services/admin_discount_codes_service'

// Admin -> Promociones -> Cupones de Descuento (requisitos 4-13).
//
// Seguridad (requisito 11): cada mutación llama a requireAdmin() ANTES de
// tocar nada — una Server Action es alcanzable por POST directo sin pasar
// por proxy.ts, así que este check se repite en cada punto de entrada, igual
// que en admin_promotions_actions.ts. El acceso a la tabla vive en
// admin_discount_codes_service.ts, que usa exclusivamente createAdminClient()
// (service_role); discount_codes tiene RLS deny-all, así que no hay forma de
// crear/editar/eliminar un cupón desde el navegador vía PostgREST.
//
// La validación de formato/rango del código y del porcentaje también corre
// en el servicio (última barrera antes de la base de datos) — acá se repite
// la de forma para dar el mensaje amigable cuanto antes y no depender de la
// del cliente (requisito 7).

const CODE_PATTERN = /^[A-Z0-9]+$/

function parseCodeInput(raw: string): { code: string } | { error: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { error: 'El código es obligatorio.' }
  // Valida ANTES de normalizar: un código con minúsculas o símbolos se
  // rechaza (requisito 7), nunca se "arregla" en silencio. El servicio
  // repite esta validación y además normaliza a mayúsculas para persistir.
  if (!CODE_PATTERN.test(trimmed)) {
    return { error: 'El código solo puede contener letras mayúsculas y números, sin espacios ni símbolos.' }
  }
  return { code: trimmed.toUpperCase() }
}

function parsePercentageInput(raw: string): { value: number } | { error: string } {
  const trimmed = raw.trim()
  if (!trimmed || !/^\d+$/.test(trimmed)) {
    return { error: 'El descuento debe ser un número entero, sin decimales ni signos.' }
  }
  const value = Number(trimmed)
  if (value < MIN_DISCOUNT_PERCENTAGE || value > MAX_DISCOUNT_PERCENTAGE) {
    return { error: `El descuento debe estar entre ${MIN_DISCOUNT_PERCENTAGE}% y ${MAX_DISCOUNT_PERCENTAGE}%.` }
  }
  return { value }
}

export async function listDiscountCodesAction(): Promise<{ codes?: AdminDiscountCode[]; error?: string }> {
  try {
    await requireAdmin()
    return { codes: await listDiscountCodes() }
  } catch (err) {
    return { error: errorMessage(err, 'No se pudieron cargar los cupones de descuento') }
  }
}

export async function createDiscountCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const parsedCode = parseCodeInput((formData.get('code') as string | null) ?? '')
    if ('error' in parsedCode) return { error: parsedCode.error }

    const parsedPercentage = parsePercentageInput((formData.get('discount_percentage') as string | null) ?? '')
    if ('error' in parsedPercentage) return { error: parsedPercentage.error }

    await createDiscountCode({ code: parsedCode.code, discountPercentage: parsedPercentage.value })

    revalidatePath('/admin/promociones')
    return { success: 'Cupón creado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear el cupón') }
  }
}

export async function updateDiscountCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = (formData.get('id') as string | null)?.trim()
    if (!id) return { error: 'Falta el identificador del cupón' }

    const parsedCode = parseCodeInput((formData.get('code') as string | null) ?? '')
    if ('error' in parsedCode) return { error: parsedCode.error }

    const parsedPercentage = parsePercentageInput((formData.get('discount_percentage') as string | null) ?? '')
    if ('error' in parsedPercentage) return { error: parsedPercentage.error }

    await updateDiscountCode(id, { code: parsedCode.code, discountPercentage: parsedPercentage.value })

    revalidatePath('/admin/promociones')
    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

export async function setDiscountCodeActiveAction(id: string, active: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!id) return { error: 'Falta el identificador del cupón' }
    await setDiscountCodeActive(id, active)

    revalidatePath('/admin/promociones')
    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el estado del cupón') }
  }
}

export async function deleteDiscountCodeAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!id) return { error: 'Falta el identificador del cupón' }
    await deleteDiscountCode(id)

    revalidatePath('/admin/promociones')
    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar el cupón') }
  }
}
