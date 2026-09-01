import { RETURN_WINDOW_BUSINESS_DAYS } from '@/lib/returns/return_constants'
import { businessDaysElapsed } from '@/lib/utils/business_days'
import { bogotaParts } from '@/lib/utils/bogota_time'
import type { ReturnReason } from '@/types/database'

// ============================================================
// Reglas de ventana de devolución — retracto vs garantía (CENTRALIZADAS)
// ============================================================
// Módulo puro (sin Supabase). Única fuente de verdad de:
//   - RETRACTO / devolución comercial: 5 días HÁBILES desde delivered_at.
//   - GARANTÍA: 90 días CALENDARIO desde delivered_at.
// No se mezclan: cada motivo cae en una sola ventana.
//
// Espejo de la lógica autoritativa en Postgres (create_return +
// within_business_days / within_calendar_days, ver
// 20261010000000_returns_flow_warranty.sql). Estos helpers deciden qué
// mostrar/habilitar en la UI para no ofrecer una acción que el servidor va
// a rechazar.

// Días hábiles del retracto (alias del valor ya centralizado).
export const RETRACTO_WINDOW_BUSINESS_DAYS = RETURN_WINDOW_BUSINESS_DAYS

// ÚNICO lugar con el número "90". Todo lo demás (validación, tutorial,
// políticas, PDF, correos) lo importa de aquí.
export const WARRANTY_WINDOW_CALENDAR_DAYS = 90

export type ReturnClaimType = 'retracto' | 'garantia'

// Clasificación de cada motivo. Espejo de v_retracto_reasons en create_return.
export const RETURN_REASON_CLAIM_TYPE: Record<ReturnReason, ReturnClaimType> = {
  talla_incorrecta: 'retracto',
  color_incorrecto: 'retracto',
  retracto: 'retracto',
  otro: 'retracto',
  producto_equivocado: 'garantia',
  producto_averiado: 'garantia',
  defecto_fabrica: 'garantia',
  no_cumple_descripcion: 'garantia',
}

export const RETURN_CLAIM_TYPE_LABELS: Record<ReturnClaimType, string> = {
  retracto: 'Retracto / devolución comercial',
  garantia: 'Garantía',
}

export function claimTypeForReason(reason: ReturnReason): ReturnClaimType {
  return RETURN_REASON_CLAIM_TYPE[reason] ?? 'retracto'
}

function isValidDate(value: string | null | undefined): value is string {
  return !!value && !Number.isNaN(new Date(value).getTime())
}

// Días CALENDARIO transcurridos desde `fromISO` hasta `nowISO`, contados por
// fecha de pared de Bogotá (mismo criterio de zona que businessDaysElapsed).
// Mismo día -> 0; futuro -> 0.
function calendarDaysElapsed(fromISO: string, nowISO: string = new Date().toISOString()): number {
  const from = bogotaParts(fromISO)
  const now = bogotaParts(nowISO)
  const fromUtc = Date.UTC(from.year, from.month - 1, from.day)
  const nowUtc = Date.UTC(now.year, now.month - 1, now.day)
  const diff = Math.floor((nowUtc - fromUtc) / (24 * 60 * 60 * 1000))
  return Math.max(0, diff)
}

// Ventana de retracto: 5 días hábiles desde la entrega (el día de la entrega
// es el día 0). Espejo de within_business_days(delivered_at, 5).
export function isWithinRetractoWindow(
  deliveredAt: string | null | undefined,
  nowISO: string = new Date().toISOString()
): boolean {
  if (!isValidDate(deliveredAt)) return false
  return businessDaysElapsed(deliveredAt, nowISO) <= RETRACTO_WINDOW_BUSINESS_DAYS
}

// Ventana de garantía: 90 días calendario desde la entrega. Espejo de
// within_calendar_days(delivered_at, 90).
export function isWithinWarrantyWindow(
  deliveredAt: string | null | undefined,
  nowISO: string = new Date().toISOString()
): boolean {
  if (!isValidDate(deliveredAt)) return false
  return calendarDaysElapsed(deliveredAt, nowISO) <= WARRANTY_WINDOW_CALENDAR_DAYS
}

// ¿El motivo elegido todavía está dentro de SU ventana?
export function isReasonWithinWindow(
  reason: ReturnReason,
  deliveredAt: string | null | undefined,
  nowISO: string = new Date().toISOString()
): boolean {
  return claimTypeForReason(reason) === 'retracto'
    ? isWithinRetractoWindow(deliveredAt, nowISO)
    : isWithinWarrantyWindow(deliveredAt, nowISO)
}

// ¿Queda ALGUNA ventana abierta (retracto o garantía)? Para decidir si se
// muestra el botón "Solicitar devolución" y si se abre el asistente.
export function anyReturnWindowOpen(
  deliveredAt: string | null | undefined,
  nowISO: string = new Date().toISOString()
): boolean {
  return isWithinRetractoWindow(deliveredAt, nowISO) || isWithinWarrantyWindow(deliveredAt, nowISO)
}
