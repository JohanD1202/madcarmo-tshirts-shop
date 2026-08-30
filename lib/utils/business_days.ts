import { bogotaParts } from './bogota_time'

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
