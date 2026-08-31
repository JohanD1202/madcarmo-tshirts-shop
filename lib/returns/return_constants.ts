import type { ReturnReason, ReturnStatus } from '@/types/database'

// ============================================================
// Catálogos del sistema de devoluciones (Mi Cuenta + Panel Admin)
// ============================================================
// Única fuente de verdad de opciones, etiquetas y flujo de estados. Los
// VALORES coinciden con los CHECK de public.returns / public.return_items
// (ver 20261009000000_returns_system.sql) — si cambian acá, cambian allá
// con una nueva migración. Mismo patrón que lib/pqrsf/pqrsf_constants.ts y
// lib/constants/order_status.ts.

// ---------- Número de devolución ----------
export const RETURN_NUMBER_PREFIX = 'DEV-MDC-'
// Formato DEV-MDC-0001 (mínimo 4 dígitos, admite más si la secuencia crece).
export const RETURN_NUMBER_REGEX = /^DEV-MDC-\d{4,}$/

export function isValidReturnNumber(value: string): boolean {
  return RETURN_NUMBER_REGEX.test(value.trim().toUpperCase())
}

// ---------- Ventana de solicitud ----------
// Días hábiles desde la entrega (delivered_at). Espejo de la llamada
// within_business_days(delivered_at, 5) en create_return.
export const RETURN_WINDOW_BUSINESS_DAYS = 5

// ---------- Motivos (por línea) ----------
export const RETURN_REASON_OPTIONS: { value: ReturnReason; label: string }[] = [
  { value: 'talla_incorrecta', label: 'Talla incorrecta' },
  { value: 'color_incorrecto', label: 'Color incorrecto' },
  { value: 'producto_equivocado', label: 'Recibí un producto equivocado' },
  { value: 'producto_averiado', label: 'Producto averiado en el transporte' },
  { value: 'defecto_fabrica', label: 'Defecto de fábrica' },
  { value: 'no_cumple_descripcion', label: 'No cumple lo descrito en la página' },
  { value: 'retracto', label: 'Derecho de retracto (ya no lo quiero)' },
  { value: 'otro', label: 'Otro' },
]

export const RETURN_REASON_VALUES = RETURN_REASON_OPTIONS.map((o) => o.value)

export const RETURN_REASON_LABELS: Record<ReturnReason, string> = Object.fromEntries(
  RETURN_REASON_OPTIONS.map((o) => [o.value, o.label])
) as Record<ReturnReason, string>

// Motivos que exigen adjuntar al menos una foto de evidencia (paso 5 del
// flujo). El resto la deja opcional.
export const RETURN_REASONS_REQUIRING_EVIDENCE: ReturnReason[] = [
  'producto_equivocado',
  'producto_averiado',
  'defecto_fabrica',
  'no_cumple_descripcion',
]

export function reasonRequiresEvidence(reason: ReturnReason): boolean {
  return RETURN_REASONS_REQUIRING_EVIDENCE.includes(reason)
}

// ---------- Estados ----------
export const RETURN_STATUS_OPTIONS: { value: ReturnStatus; label: string }[] = [
  { value: 'solicitud_recibida', label: 'Solicitud recibida' },
  { value: 'en_revision', label: 'En revisión' },
  { value: 'informacion_adicional_requerida', label: 'Información adicional requerida' },
  { value: 'aprobada', label: 'Aprobada' },
  { value: 'recogida_pendiente', label: 'Recogida pendiente' },
  { value: 'en_transito', label: 'En tránsito' },
  { value: 'recibida', label: 'Recibida' },
  { value: 'en_inspeccion', label: 'En inspección' },
  { value: 'aceptada', label: 'Aceptada' },
  { value: 'no_aceptada', label: 'No aceptada' },
  { value: 'reembolso_pendiente', label: 'Reembolso pendiente' },
  { value: 'reembolsada', label: 'Reembolsada' },
  { value: 'rechazada', label: 'Rechazada' },
  { value: 'cerrada', label: 'Cerrada' },
]

export const RETURN_STATUS_VALUES = RETURN_STATUS_OPTIONS.map((o) => o.value)

export const RETURN_STATUS_LABELS: Record<ReturnStatus, string> = Object.fromEntries(
  RETURN_STATUS_OPTIONS.map((o) => [o.value, o.label])
) as Record<ReturnStatus, string>

export const RETURN_INITIAL_STATUS: ReturnStatus = 'solicitud_recibida'

// "Activa" = ni cerrada ni rechazada (para avisos en Mi Cuenta / ficha de
// cliente).
export const RETURN_ACTIVE_STATUSES: ReturnStatus[] = RETURN_STATUS_VALUES.filter(
  (s) => s !== 'cerrada' && s !== 'rechazada'
)

// ---------- Flujo forward-only ----------
// Espejo EXACTO del trigger returns_prevent_status_regression en Postgres y
// del check de la Server Action (lib/returns/return_status_rules.ts). Solo
// avanza; 'cerrada' es terminal.
export const RETURN_STATUS_TRANSITIONS: Record<ReturnStatus, ReturnStatus[]> = {
  solicitud_recibida: ['en_revision'],
  en_revision: ['informacion_adicional_requerida', 'aprobada', 'rechazada'],
  informacion_adicional_requerida: ['aprobada', 'rechazada'],
  aprobada: ['recogida_pendiente'],
  recogida_pendiente: ['en_transito'],
  en_transito: ['recibida'],
  recibida: ['en_inspeccion'],
  en_inspeccion: ['aceptada', 'no_aceptada'],
  aceptada: ['reembolso_pendiente'],
  no_aceptada: ['cerrada'],
  reembolso_pendiente: ['reembolsada'],
  reembolsada: ['cerrada'],
  rechazada: ['cerrada'],
  cerrada: [],
}

// Clases de badge por estado — mismo lenguaje visual que
// ORDER_STATUS_BADGE_CLASSES / PQRSF_STATUS_BADGE_CLASSES.
export const RETURN_STATUS_BADGE_CLASSES: Record<ReturnStatus, string> = {
  solicitud_recibida: 'bg-blue-50 text-blue-700 dark:bg-blue-950/40 dark:text-blue-400',
  en_revision: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  informacion_adicional_requerida: 'bg-orange-50 text-orange-700 dark:bg-orange-950/40 dark:text-orange-400',
  aprobada: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400',
  recogida_pendiente: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-950/40 dark:text-cyan-400',
  en_transito: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  recibida: 'bg-purple-50 text-purple-700 dark:bg-purple-950/40 dark:text-purple-400',
  en_inspeccion: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  aceptada: 'bg-teal-50 text-teal-700 dark:bg-teal-950/40 dark:text-teal-400',
  no_aceptada: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400',
  reembolso_pendiente: 'bg-amber-50 text-amber-700 dark:bg-amber-950/40 dark:text-amber-400',
  reembolsada: 'bg-green-50 text-green-700 dark:bg-green-950/40 dark:text-green-400',
  rechazada: 'bg-red-50 text-red-700 dark:bg-red-950/40 dark:text-red-400',
  cerrada: 'bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400',
}
