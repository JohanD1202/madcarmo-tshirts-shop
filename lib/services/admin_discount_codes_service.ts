import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import type { AdminDiscountCode } from '@/types/database'

// Administración del catálogo de cupones (Admin -> Promociones -> Cupones de
// Descuento). public.discount_codes tiene RLS deny-all (ver
// 20260918000000_discount_codes.sql): ni anon ni authenticated pueden
// leerla/escribirla vía PostgREST — igual patrón que newsletter_subscribers.
// Toda esta capa usa exclusivamente createAdminClient() (service_role, se
// salta RLS), nunca el cliente de sesión normal, y NUNCA se importa desde un
// componente 'use client'. La autorización de "quién puede llegar a llamar
// esto" la resuelve proxy.ts para las páginas de solo lectura de /admin y
// requireAdmin() para cada Server Action de mutación (ver
// lib/actions/admin_discount_codes_actions.ts) — mismo esquema que el resto
// del panel (admin_customers_service.ts, admin_promotions_actions.ts).
//
// Esta capa SOLO administra el catálogo. Validar/redimir un código sigue
// pasando exclusivamente por evaluate_discount_code / validate_discount_code
// / prepare_wompi_payment / finalize_wompi_payment_attempt (requisito 12) —
// nada de acá se mete en ese camino. Un cupón con active=false lo rechaza
// automáticamente evaluate_discount_code (ver la migración): no se duplica
// esa regla en ningún lado.

const COLUMNS = 'id, code, discount_type, discount_value, active, starts_at, ends_at, created_at, updated_at'

// Solo letras MAYÚSCULAS y números (requisito 7). Rechaza minúsculas,
// espacios, guiones y cualquier otro carácter. La validación equivalente
// existe también en el Server Action (nunca se confía solo en el cliente),
// acá es la última barrera antes de tocar la base de datos.
const CODE_PATTERN = /^[A-Z0-9]+$/

export const MIN_DISCOUNT_PERCENTAGE = 1
export const MAX_DISCOUNT_PERCENTAGE = 100

type DiscountCodeRow = Omit<AdminDiscountCode, 'has_redemptions'>

export class DiscountCodeValidationError extends AppError {
  constructor(message: string) {
    super(message, 'DISCOUNT_CODE_INVALID', 400)
  }
}

// Valida el formato ESTRICTO sobre el valor recibido (requisito 7: "No
// permitir letras minúsculas / espacios / caracteres especiales. No confiar
// en la validación del cliente."): un código que llegue con minúsculas
// (madcarmo10, MadCarmo10), espacios (VERANO 20) o símbolos (VERANO-20) se
// rechaza acá aunque el cliente lo hubiera dejado pasar. Luego lo normaliza
// SIEMPRE a mayúsculas antes de devolverlo para persistir (requisito 7:
// "Normalizar siempre a uppercase en el servidor") — redundante para un
// valor que ya pasó CODE_PATTERN, pero es la garantía explícita de que
// nunca se guarda otra cosa, y va en línea con el índice único
// case-insensitive upper(code) de la tabla.
function normalizeAndValidateCode(rawCode: string): string {
  const code = rawCode.trim()
  if (!code) throw new DiscountCodeValidationError('El código es obligatorio.')
  if (!CODE_PATTERN.test(code)) {
    throw new DiscountCodeValidationError('El código solo puede contener letras mayúsculas y números, sin espacios ni símbolos.')
  }
  return code.toUpperCase()
}

function validatePercentage(value: number): number {
  if (!Number.isFinite(value) || !Number.isInteger(value)) {
    throw new DiscountCodeValidationError('El descuento debe ser un número entero.')
  }
  if (value < MIN_DISCOUNT_PERCENTAGE || value > MAX_DISCOUNT_PERCENTAGE) {
    throw new DiscountCodeValidationError(
      `El descuento debe estar entre ${MIN_DISCOUNT_PERCENTAGE}% y ${MAX_DISCOUNT_PERCENTAGE}%.`
    )
  }
  return value
}

// Traduce los errores que la base de datos ya garantiza a un mensaje
// amigable, sin duplicar la regla en la aplicación:
//   23505 -> índice único discount_codes_code_key (upper(code)): el código ya existe.
//   23503 -> FK discount_code_redemptions.discount_code_id (sin CASCADE): el
//            cupón tiene redenciones históricas y no puede borrarse.
function translateDbError(error: { code?: string; message?: string } | null, fallback: string): void {
  if (!error) return
  if (error.code === '23505') throw new DiscountCodeValidationError('Este código ya existe.')
  if (error.code === '23503') {
    throw new DiscountCodeValidationError(
      'Este cupón ya tiene compras asociadas y no puede eliminarse. Desactívalo para que no pueda volver a usarse.'
    )
  }
  throw new AppError(fallback, error.code)
}

// Lista TODOS los cupones (activos e inactivos — requisito 5), del más
// reciente al más antiguo. Adjunta has_redemptions contando
// discount_code_redemptions: la UI lo usa para no ofrecer "Eliminar" en un
// cupón que ya es parte del histórico (requisito 9) — el borrado físico lo
// bloquea igual la FK, esto solo evita que el Admin llegue a intentarlo.
export async function listDiscountCodes(): Promise<AdminDiscountCode[]> {
  const admin = createAdminClient()

  const { data, error } = await admin
    .from('discount_codes')
    .select(COLUMNS)
    .order('created_at', { ascending: false })

  if (error) throw new AppError('No se pudieron cargar los cupones de descuento', error.code)

  const rows = (data ?? []) as DiscountCodeRow[]
  if (rows.length === 0) return []

  const { data: redemptionRows, error: redemptionsError } = await admin
    .from('discount_code_redemptions')
    .select('discount_code_id')

  if (redemptionsError) throw new AppError('No se pudieron cargar las redenciones de cupones', redemptionsError.code)

  const withRedemptions = new Set((redemptionRows ?? []).map((row) => row.discount_code_id as string))

  return rows.map((row) => ({ ...row, has_redemptions: withRedemptions.has(row.id) }))
}

// Cuenta las redenciones de UN cupón — usado antes de borrar (requisito 9)
// para dar un mensaje claro sin depender de que reviente la FK.
export async function countDiscountCodeRedemptions(id: string): Promise<number> {
  const admin = createAdminClient()
  const { count, error } = await admin
    .from('discount_code_redemptions')
    .select('id', { count: 'exact', head: true })
    .eq('discount_code_id', id)

  if (error) throw new AppError('No se pudo verificar el histórico del cupón', error.code)
  return count ?? 0
}

export type DiscountCodeInput = { code: string; discountPercentage: number }

// Crea un cupón nuevo. active = true por defecto (requisito 7), discount_type
// 'percentage' (único tipo que administra esta UI). El código se guarda
// SIEMPRE normalizado a mayúsculas.
export async function createDiscountCode({ code, discountPercentage }: DiscountCodeInput): Promise<AdminDiscountCode> {
  const normalizedCode = normalizeAndValidateCode(code)
  const percentage = validatePercentage(discountPercentage)

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('discount_codes')
    .insert({ code: normalizedCode, discount_type: 'percentage', discount_value: percentage, active: true })
    .select(COLUMNS)
    .single()

  translateDbError(error, 'No se pudo crear el cupón')

  return { ...(data as DiscountCodeRow), has_redemptions: false }
}

// Edita código y/o porcentaje de un cupón existente. NO toca
// discount_code_redemptions (requisito 8: el histórico es un ledger
// inmutable — cada compra conservó el % que realmente se le aplicó, ver
// discount_code_redemptions.discount_percentage). El cambio solo afecta
// usos futuros del código.
export async function updateDiscountCode(id: string, { code, discountPercentage }: DiscountCodeInput): Promise<AdminDiscountCode> {
  const normalizedCode = normalizeAndValidateCode(code)
  const percentage = validatePercentage(discountPercentage)

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('discount_codes')
    .update({ code: normalizedCode, discount_value: percentage })
    .eq('id', id)
    .select(COLUMNS)
    .single()

  translateDbError(error, 'No se pudo actualizar el cupón')
  if (!data) throw new AppError('El cupón que intentas editar ya no existe', 'NOT_FOUND', 404)

  const hasRedemptions = (await countDiscountCodeRedemptions(id)) > 0
  return { ...(data as DiscountCodeRow), has_redemptions: hasRedemptions }
}

// Activa/desactiva un cupón (requisito 6). La UI solo refleja este valor;
// quien de verdad rechaza un cupón inactivo en el checkout es
// evaluate_discount_code (validate_discount_code y prepare_wompi_payment lo
// reutilizan) — no se duplica esa regla acá.
export async function setDiscountCodeActive(id: string, active: boolean): Promise<void> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('discount_codes')
    .update({ active })
    .eq('id', id)
    .select('id')
    .maybeSingle()

  if (error) throw new AppError('No se pudo actualizar el estado del cupón', error.code)
  if (!data) throw new AppError('El cupón que intentas actualizar ya no existe', 'NOT_FOUND', 404)
}

// Borra un cupón SOLO si no tiene redenciones históricas (requisito 9). Con
// redenciones, se rechaza con un mensaje que le pide al Admin desactivarlo:
// discount_code_redemptions debe seguir funcionando como ledger histórico y
// las compras pasadas deben conservar el descuento que realmente se aplicó.
// La FK sin CASCADE es la garantía dura; este pre-chequeo solo da un mejor
// mensaje.
export async function deleteDiscountCode(id: string): Promise<void> {
  if ((await countDiscountCodeRedemptions(id)) > 0) {
    throw new DiscountCodeValidationError(
      'Este cupón ya tiene compras asociadas y no puede eliminarse. Desactívalo para que no pueda volver a usarse.'
    )
  }

  const admin = createAdminClient()
  const { error } = await admin.from('discount_codes').delete().eq('id', id)

  translateDbError(error, 'No se pudo eliminar el cupón')
}
