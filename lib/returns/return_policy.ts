import { RETURN_WINDOW_BUSINESS_DAYS } from '@/lib/returns/return_constants'
import { addBusinessDays, businessDaysElapsed } from '@/lib/utils/business_days'
import { bogotaParts, bogotaWallClockToISOString } from '@/lib/utils/bogota_time'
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

// Descripción corta del plazo de cada régimen — texto reutilizado tal cual en
// el asistente (ReturnRequestWizard), el tutorial y la política, para que el
// número y la unidad ("días hábiles" vs "días calendario") nunca se escriban
// dos veces distinto.
export const RETURN_CLAIM_TYPE_WINDOW_LABELS: Record<ReturnClaimType, string> = {
  retracto: `${RETRACTO_WINDOW_BUSINESS_DAYS} días hábiles desde la entrega`,
  garantia: `${WARRANTY_WINDOW_CALENDAR_DAYS} días calendario desde la entrega`,
}

export function claimTypeForReason(reason: ReturnReason): ReturnClaimType {
  return RETURN_REASON_CLAIM_TYPE[reason] ?? 'retracto'
}

// Regímenes presentes en una devolución a partir de los motivos de sus
// líneas. Una devolución puede mezclar líneas de retracto y de garantía
// (create_return valida cada una contra SU ventana), así que devuelve el
// conjunto — orden estable: retracto antes que garantía. Lista vacía -> [].
// Única fuente para clasificar una devolución entera (la usa
// ReturnClaimTypeBadge en el detalle de Admin); nunca se reimplementa la
// clasificación.
export function returnClaimTypes(reasons: readonly ReturnReason[]): ReturnClaimType[] {
  const present = new Set(reasons.map(claimTypeForReason))
  return (['retracto', 'garantia'] as ReturnClaimType[]).filter((t) => present.has(t))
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

// ============================================================
// Fecha LÍMITE de cada ventana (solo para mostrar "tienes hasta el …")
// ============================================================
// SOLO presentación: el corte autoritativo lo hacen isWithin*Window (y, del
// lado servidor, within_business_days / within_calendar_days). Estas
// funciones devuelven el ISO del último instante dentro de la ventana,
// conservando la hora de pared de la entrega.

// Último día de retracto: la entrega + 5 días hábiles (mismo modelo de
// conteo que businessDaysElapsed: el día de la entrega es el día 0).
export function retractoWindowDeadline(deliveredAt: string | null | undefined): string | null {
  if (!isValidDate(deliveredAt)) return null
  return addBusinessDays(deliveredAt, RETRACTO_WINDOW_BUSINESS_DAYS)
}

// Último día de garantía: la entrega + 90 días calendario, contados por
// fecha de pared de Bogotá.
export function warrantyWindowDeadline(deliveredAt: string | null | undefined): string | null {
  if (!isValidDate(deliveredAt)) return null
  const p = bogotaParts(deliveredAt)
  const shifted = new Date(Date.UTC(p.year, p.month - 1, p.day + WARRANTY_WINDOW_CALENDAR_DAYS))
  return bogotaWallClockToISOString(
    shifted.getUTCFullYear(),
    shifted.getUTCMonth() + 1,
    shifted.getUTCDate(),
    p.hours,
    p.minutes,
    p.seconds
  )
}

// Fecha límite de la ventana que le corresponde a un motivo concreto.
export function reasonWindowDeadline(
  reason: ReturnReason,
  deliveredAt: string | null | undefined
): string | null {
  return claimTypeForReason(reason) === 'retracto'
    ? retractoWindowDeadline(deliveredAt)
    : warrantyWindowDeadline(deliveredAt)
}
