import { bogotaParts, bogotaWallClockToISOString } from '@/lib/utils/bogota_time'

// ============================================================
// Período del Dashboard (Hoy / 7 / 30 / 90 días)
// ============================================================
// Módulo PURO (sin Supabase, sin next/headers): lo importan tanto el
// servicio del Dashboard (servidor) como el selector de período (enlaces
// ?period=…). El período SOLO afecta a los datos comerciales del
// Dashboard — nunca a Analytics ni a ninguna otra sección.

export type DashboardPeriod = 'hoy' | '7d' | '30d' | '90d'

export const DASHBOARD_PERIODS: DashboardPeriod[] = ['hoy', '7d', '30d', '90d']

export const DASHBOARD_PERIOD_LABELS: Record<DashboardPeriod, string> = {
  hoy: 'Hoy',
  '7d': '7 días',
  '30d': '30 días',
  '90d': '90 días',
}

export const DEFAULT_DASHBOARD_PERIOD: DashboardPeriod = '7d'

export function isDashboardPeriod(value: unknown): value is DashboardPeriod {
  return value === 'hoy' || value === '7d' || value === '30d' || value === '90d'
}

// "vs. …" que acompaña a cada comparación de KPI. Para 'hoy' la ventana
// anterior es "ayer hasta la misma hora"; para el resto, el bloque de días
// inmediatamente anterior de la misma longitud.
export const DASHBOARD_COMPARISON_LABEL: Record<DashboardPeriod, string> = {
  hoy: 'vs. ayer',
  '7d': 'vs. 7 días previos',
  '30d': 'vs. 30 días previos',
  '90d': 'vs. 90 días previos',
}

export type DashboardRange = {
  period: DashboardPeriod
  /** ISO — límite inferior inclusivo de la ventana actual. */
  currentStart: string
  /** ISO — instante "ahora" (límite superior exclusivo de la ventana actual). */
  now: string
  /** ISO — límite inferior inclusivo de la ventana anterior (comparación). */
  previousStart: string
  /** ISO — límite superior exclusivo de la ventana anterior (=== currentStart). */
  previousEnd: string
  /** Tamaño de cada cubo de la serie de ventas. */
  bucket: 'hour' | 'day'
  /** Milisegundos que dura cada cubo de la serie. */
  bucketMs: number
}

const HOUR_MS = 60 * 60 * 1000
const DAY_MS = 24 * HOUR_MS

// Resuelve las dos ventanas (actual + anterior de la MISMA duración) y el
// tamaño de cubo de la gráfica. Determinista respecto de `now` para poder
// testearlo. 'hoy' arranca a las 00:00 de Bogotá (no del entorno de
// ejecución); la ventana anterior siempre mide lo mismo que lo transcurrido
// de la actual, así la comparación es justa (nunca "día completo vs. día a
// medias").
export function resolveDashboardRange(
  period: DashboardPeriod,
  now: Date = new Date()
): DashboardRange {
  const nowMs = now.getTime()

  let currentStartMs: number
  let bucket: 'hour' | 'day'

  if (period === 'hoy') {
    const { year, month, day } = bogotaParts(now.toISOString())
    currentStartMs = new Date(bogotaWallClockToISOString(year, month, day, 0, 0, 0)).getTime()
    bucket = 'hour'
  } else {
    const days = period === '7d' ? 7 : period === '30d' ? 30 : 90
    currentStartMs = nowMs - days * DAY_MS
    bucket = 'day'
  }

  const elapsed = Math.max(0, nowMs - currentStartMs)
  const previousStartMs = currentStartMs - elapsed

  return {
    period,
    currentStart: new Date(currentStartMs).toISOString(),
    now: new Date(nowMs).toISOString(),
    previousStart: new Date(previousStartMs).toISOString(),
    previousEnd: new Date(currentStartMs).toISOString(),
    bucket,
    bucketMs: bucket === 'hour' ? HOUR_MS : DAY_MS,
  }
}
