import { addBusinessDays, businessDaysElapsed } from '@/lib/utils/business_days'

// ============================================================
// Plazo máximo de una PQRSF
// ============================================================
// Cada PQRSF tiene un plazo máximo de 15 DÍAS HÁBILES contados desde su
// created_at, conservando la hora exacta de creación. Toda la lógica vive
// acá (módulo puro, sin React/Supabase): Panel Admin (card + detalle + PDF),
// filtro por plazo y consulta pública derivan TODOS de estas funciones —
// nunca se reimplementa la fórmula. El servidor sigue siendo la fuente de
// verdad de created_at; acá solo se deriva, no se persiste (el color/nivel
// no se guarda en DB).
//
// Festivos colombianos: `holidays` (fechas 'YYYY-MM-DD') se acepta y descuenta
// pero hoy se invoca SIEMPRE vacío. El día que exista un calendario de
// festivos, se pasa acá sin rehacer nada más.

export const PQRSF_DEADLINE_BUSINESS_DAYS = 15

// Umbrales de DÍAS HÁBILES RESTANTES para el semáforo:
//   restantes >= 10            -> verde
//   5 <= restantes < 10        -> anaranjado
//   0 <= restantes < 5         -> rojo
//   ya venció                  -> vencido (rojo)
export const PQRSF_DEADLINE_ORANGE_THRESHOLD = 10
export const PQRSF_DEADLINE_RED_THRESHOLD = 5

export type PqrsfDeadlineLevel = 'green' | 'orange' | 'red' | 'overdue'

export type PqrsfDeadlineInfo = {
  // Instante límite (ISO/UTC). Conserva la hora de pared de creación.
  deadlineISO: string
  // Días hábiles que faltan hasta el plazo. 0 si ya venció.
  businessDaysRemaining: number
  level: PqrsfDeadlineLevel
  isOverdue: boolean
}

// created_at -> instante límite (created_at + 15 días hábiles, misma hora).
export function calculatePqrsfDeadline(
  createdAtISO: string,
  opts: { holidays?: string[] } = {}
): string {
  return addBusinessDays(createdAtISO, PQRSF_DEADLINE_BUSINESS_DAYS, opts)
}

// Estado del plazo en un momento dado (`nowISO`, por defecto ahora). El nivel
// se DERIVA del tiempo restante real, nunca se guarda.
export function getPqrsfDeadlineInfo(
  createdAtISO: string,
  nowISO?: string,
  opts: { holidays?: string[] } = {}
): PqrsfDeadlineInfo {
  const now = nowISO ?? new Date().toISOString()
  const deadlineISO = calculatePqrsfDeadline(createdAtISO, opts)
  const isOverdue = new Date(now).getTime() >= new Date(deadlineISO).getTime()

  const businessDaysRemaining = isOverdue ? 0 : businessDaysElapsed(now, deadlineISO, opts)

  let level: PqrsfDeadlineLevel
  if (isOverdue) level = 'overdue'
  else if (businessDaysRemaining < PQRSF_DEADLINE_RED_THRESHOLD) level = 'red'
  else if (businessDaysRemaining < PQRSF_DEADLINE_ORANGE_THRESHOLD) level = 'orange'
  else level = 'green'

  return { deadlineISO, businessDaysRemaining, level, isOverdue }
}

// ============================================================
// Filtro por plazo (Panel Admin)
// ============================================================
// Los mismos rangos que el semáforo. Se resuelve como un rango sobre
// `created_at` (invirtiendo la fórmula del plazo): así el filtrado y la
// paginación siguen ocurriendo en Postgres y el resultado es COHERENTE con
// el color de cada card (misma constante de 15 días y mismos umbrales 5/10).
export type PqrsfDeadlineFilter = '10-15' | '5-10' | '0-5' | 'vencidas'

export const PQRSF_DEADLINE_FILTER_VALUES: PqrsfDeadlineFilter[] = ['10-15', '5-10', '0-5', 'vencidas']

export const PQRSF_DEADLINE_FILTER_OPTIONS: { value: PqrsfDeadlineFilter; label: string }[] = [
  { value: '10-15', label: '10–15 días hábiles' },
  { value: '5-10', label: '5–10 días hábiles' },
  { value: '0-5', label: '0–5 días hábiles' },
  { value: 'vencidas', label: 'Vencidas' },
]

// Rango de `created_at` que corresponde a un bucket de días hábiles restantes.
// `restantes = 15 - hábiles_transcurridos`, así que:
//   restantes >= 10  <=>  transcurridos <= 5   <=>  created_at >= (ahora - 5 hábiles)
//   restantes >= 5   <=>  transcurridos <= 10  <=>  created_at >= (ahora - 10 hábiles)
//   venció           <=>  transcurridos > 15   <=>  created_at <  (ahora - 15 hábiles)
export function pqrsfDeadlineFilterRange(
  filter: PqrsfDeadlineFilter,
  nowISO?: string,
  opts: { holidays?: string[] } = {}
): { gte?: string; lt?: string } {
  const now = nowISO ?? new Date().toISOString()
  const cutGreen = addBusinessDays(now, -(PQRSF_DEADLINE_BUSINESS_DAYS - PQRSF_DEADLINE_ORANGE_THRESHOLD), opts) // -5
  const cutOrange = addBusinessDays(now, -(PQRSF_DEADLINE_BUSINESS_DAYS - PQRSF_DEADLINE_RED_THRESHOLD), opts) // -10
  const cutOverdue = addBusinessDays(now, -PQRSF_DEADLINE_BUSINESS_DAYS, opts) // -15

  switch (filter) {
    case '10-15':
      return { gte: cutGreen }
    case '5-10':
      return { gte: cutOrange, lt: cutGreen }
    case '0-5':
      return { gte: cutOverdue, lt: cutOrange }
    case 'vencidas':
      return { lt: cutOverdue }
  }
}
