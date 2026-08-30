import { bogotaParts, bogotaWallClockToISOString } from './bogota_time'

// ============================================================
// Días hábiles transcurridos (FASE 12)
// ============================================================
// "Días hábiles" = lunes a viernes. NO se cuenta el propio día de creación:
// se cuentan los días hábiles que han pasado DESDE la creación hasta la fecha
// de referencia (hoy, por defecto). Mismo día -> 0.
//
// El cálculo se hace sobre la fecha de PARED de Bogotá (America/Bogota, UTC-5
// fijo — ver lib/utils/bogota_time.ts), no sobre la del navegador/servidor,
// para que el número sea idéntico se renderice donde se renderice.
//
// `holidays` (fechas 'YYYY-MM-DD' en hora de Bogotá) se descuenta si cae en
// día hábil. Hoy se invoca SIEMPRE sin festivos (lista vacía): el parámetro
// existe para incorporar el calendario de festivos colombianos más adelante
// sin cambiar la firma ni los llamadores (FASE 12 / FASE 19).

function bogotaDateKey(isoValue: string): string {
  const { year, month, day } = bogotaParts(isoValue)
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// 'YYYY-MM-DD' -> Date en UTC-medianoche (solo para aritmética de días, nunca
// para mostrar). getUTCDay() sobre este valor da el día de la semana correcto
// de esa fecha de pared.
function dateKeyToUtcMidnight(key: string): Date {
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d))
}

const MS_PER_DAY = 24 * 60 * 60 * 1000

export function businessDaysElapsed(
  startISO: string,
  endISO?: string,
  opts: { holidays?: string[] } = {}
): number {
  const startKey = bogotaDateKey(startISO)
  const endKey = bogotaDateKey(endISO ?? new Date().toISOString())

  const start = dateKeyToUtcMidnight(startKey)
  const end = dateKeyToUtcMidnight(endKey)
  if (end <= start) return 0

  const holidays = new Set(opts.holidays ?? [])

  let count = 0
  // Cuenta cada día en (start, end]: se avanza PRIMERO y luego se evalúa, así
  // el día de creación nunca entra.
  for (let t = start.getTime() + MS_PER_DAY; t <= end.getTime(); t += MS_PER_DAY) {
    const day = new Date(t)
    const weekday = day.getUTCDay() // 0 = domingo, 6 = sábado
    if (weekday === 0 || weekday === 6) continue
    const key = `${day.getUTCFullYear()}-${String(day.getUTCMonth() + 1).padStart(2, '0')}-${String(
      day.getUTCDate()
    ).padStart(2, '0')}`
    if (holidays.has(key)) continue
    count++
  }

  return count
}

function pad(value: number): string {
  return String(value).padStart(2, '0')
}

// Suma (o resta, si `n` es negativo) `n` días hábiles a un instante,
// CONSERVANDO la hora de pared de Bogotá del instante original (ver
// requisito "la hora de creación se conserva / el deadline conserva la hora").
// Avanza día calendario a día calendario saltando sábados, domingos y
// `holidays` — mismo modelo de conteo que businessDaysElapsed (los días se
// cuentan por su fecha de pared de Bogotá, nunca por UTC). Devuelve un ISO
// string (UTC) apto para comparar/guardar.
//
// Es la ÚNICA fórmula de aritmética de días hábiles con hora: calculatePqrsfDeadline
// (lib/pqrsf/pqrsf_deadline.ts) y el filtro por plazo del Panel Admin la
// reutilizan — nunca se reimplementa el salto de fin de semana por separado.
export function addBusinessDays(
  startISO: string,
  n: number,
  opts: { holidays?: string[] } = {}
): string {
  const { year, month, day, hours, minutes, seconds } = bogotaParts(startISO)
  const holidays = new Set(opts.holidays ?? [])
  const step = n >= 0 ? 1 : -1
  let remaining = Math.abs(Math.trunc(n))

  let y = year
  let m = month
  let d = day

  while (remaining > 0) {
    const next = new Date(Date.UTC(y, m - 1, d + step))
    y = next.getUTCFullYear()
    m = next.getUTCMonth() + 1
    d = next.getUTCDate()
    const weekday = next.getUTCDay()
    if (weekday === 0 || weekday === 6) continue
    if (holidays.has(`${y}-${pad(m)}-${pad(d)}`)) continue
    remaining--
  }

  return bogotaWallClockToISOString(y, m, d, hours, minutes, seconds)
}
