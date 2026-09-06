import {
  runSearchAnalyticsQueries,
  isSearchConsoleConfigured,
  type SearchAnalyticsApiRow,
  type SearchAnalyticsQueryRequest,
} from '@/lib/analytics/google_search_console_client'
import { type AnalyticsPeriod } from '@/lib/services/admin_analytics_service'

// SOLO SERVIDOR. Punto ÚNICO de consulta de Search Console para la sección
// inferior de Admin → Analytics: una sola tanda de consultas (KPIs +
// consultas + páginas + dispositivos + serie diaria) por período, cacheada
// 10 min en memoria del proceso. Espejo exacto de
// lib/services/admin_analytics_service.ts (GA4).
//
// AISLAMIENTO: este módulo es independiente del de GA4. Solo comparte con él
// el TIPO `AnalyticsPeriod` (el selector de período de la página es común).
// Un fallo aquí devuelve { ok: false } — nunca lanza hacia la página — así
// que la sección de Google Analytics sigue renderizando con normalidad.

// Reexport del tipo de período para que los componentes de Search Console no
// tengan que importar del servicio de GA4.
export type { AnalyticsPeriod } from '@/lib/services/admin_analytics_service'

// Search Console entrega los datos con ~2-3 días de retraso y casi nunca
// tiene datos del día actual: "Hoy" devolverá normalmente vacío y se
// mostrará el estado "sin datos" (no se inventa nada). Las ventanas 7d/30d
// incluyen hoy (6/29 días atrás → hoy).
const PERIOD_DAYS_BACK: Record<AnalyticsPeriod, number> = {
  hoy: 0,
  '7d': 6,
  '30d': 29,
}

// 'YYYY-MM-DD' en America/Bogota (zona de la tienda) como Date UTC a
// medianoche, para poder restar días sin líos de huso.
function bogotaToday(): Date {
  const ymd = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Bogota',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
  return new Date(`${ymd}T00:00:00Z`)
}

function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10)
}

function periodDateRange(period: AnalyticsPeriod): { startDate: string; endDate: string } {
  const today = bogotaToday()
  const start = new Date(today)
  start.setUTCDate(start.getUTCDate() - PERIOD_DAYS_BACK[period])
  return { startDate: isoDate(start), endDate: isoDate(today) }
}

// Etiquetas legibles para la dimensión `device` de Search Console
// (keys: DESKTOP / MOBILE / TABLET).
const DEVICE_LABELS: Record<string, string> = {
  DESKTOP: 'Escritorio',
  MOBILE: 'Móvil',
  TABLET: 'Tablet',
}

// ---- DTO que consume la página ----

export type SearchConsoleKpis = {
  clicks: number
  impressions: number
  ctr: number // fracción 0..1 (media ponderada que devuelve Google)
  position: number // posición media (1 = arriba del todo)
}

export type SearchConsoleRow = {
  key: string // texto de la consulta / URL de la página / clave de dispositivo
  label: string // igual que `key`, salvo dispositivos (Escritorio/Móvil/Tablet)
  clicks: number
  impressions: number
  ctr: number
  position: number
}

export type SearchConsoleTimePoint = {
  date: string // 'YYYY-MM-DD'
  clicks: number
  impressions: number
}

export type SearchConsoleDashboard = {
  period: AnalyticsPeriod
  kpis: SearchConsoleKpis
  queries: SearchConsoleRow[]
  pages: SearchConsoleRow[]
  devices: SearchConsoleRow[]
  timeSeries: SearchConsoleTimePoint[]
}

export type SearchConsoleResult =
  | { ok: true; data: SearchConsoleDashboard }
  | { ok: false; reason: 'not_configured' | 'gsc_error' }

// ---- Helpers de lectura ----

function num(value: number | undefined): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0
}

function toMetricRow(row: SearchAnalyticsApiRow): Omit<SearchConsoleRow, 'key' | 'label'> {
  return {
    clicks: num(row.clicks),
    impressions: num(row.impressions),
    ctr: num(row.ctr),
    position: num(row.position),
  }
}

function toRows(apiRows: SearchAnalyticsApiRow[], labelOf?: (key: string) => string): SearchConsoleRow[] {
  return apiRows
    .map((row) => {
      const key = row.keys?.[0] ?? ''
      return { key, label: labelOf ? labelOf(key) : key, ...toMetricRow(row) }
    })
    .filter((row) => row.key !== '')
    .sort((a, b) => b.clicks - a.clicks)
}

// ---- Construcción de las 5 consultas ----

function buildQueryRequests(period: AnalyticsPeriod): SearchAnalyticsQueryRequest[] {
  const { startDate, endDate } = periodDateRange(period)
  const base = { startDate, endDate, type: 'web' as const }

  return [
    { ...base }, // 0) KPIs: sin dimensiones → fila única agregada.
    { ...base, dimensions: ['query'], rowLimit: 20 }, // 1) Top consultas.
    { ...base, dimensions: ['page'], rowLimit: 20 }, // 2) Top páginas.
    { ...base, dimensions: ['device'], rowLimit: 10 }, // 3) Dispositivos.
    { ...base, dimensions: ['date'], rowLimit: 500 }, // 4) Serie diaria.
  ]
}

function transformDashboard(
  period: AnalyticsPeriod,
  results: SearchAnalyticsApiRow[][]
): SearchConsoleDashboard {
  const [totals, queryRows, pageRows, deviceRows, dateRows] = [
    results[0] ?? [],
    results[1] ?? [],
    results[2] ?? [],
    results[3] ?? [],
    results[4] ?? [],
  ]

  const totalsRow = totals[0]
  const kpis: SearchConsoleKpis = {
    clicks: num(totalsRow?.clicks),
    impressions: num(totalsRow?.impressions),
    ctr: num(totalsRow?.ctr),
    position: num(totalsRow?.position),
  }

  const timeSeries: SearchConsoleTimePoint[] = dateRows
    .map((row) => ({
      date: row.keys?.[0] ?? '',
      clicks: num(row.clicks),
      impressions: num(row.impressions),
    }))
    .filter((point) => /^\d{4}-\d{2}-\d{2}$/.test(point.date))
    .sort((a, b) => a.date.localeCompare(b.date))

  return {
    period,
    kpis,
    queries: toRows(queryRows),
    pages: toRows(pageRows),
    devices: toRows(deviceRows, (key) => DEVICE_LABELS[key] ?? key),
    timeSeries,
  }
}

export function isSearchConsoleDashboardEmpty(data: SearchConsoleDashboard): boolean {
  const { kpis, queries, pages, devices, timeSeries } = data
  const anyKpi = kpis.clicks > 0 || kpis.impressions > 0
  return !(
    anyKpi ||
    queries.length > 0 ||
    pages.length > 0 ||
    devices.some((d) => d.clicks > 0 || d.impressions > 0) ||
    timeSeries.some((p) => p.clicks > 0 || p.impressions > 0)
  )
}

// Consulta cruda a Search Console (sin caché) — usada por
// getAdminSearchConsoleDashboard y por los tests. Lanza SearchConsoleApiError
// si Search Console no responde.
export async function buildSearchConsoleDashboard(
  period: AnalyticsPeriod
): Promise<SearchConsoleDashboard> {
  const results = await runSearchAnalyticsQueries(buildQueryRequests(period))
  return transformDashboard(period, results)
}

// ---- Caché en memoria del proceso (10 min por período) ----
// Mismo criterio que admin_analytics_service.ts: sin infraestructura
// compartida. Por instancia serverless; se recalcula al expirar o reiniciar.
// SOLO se cachean respuestas exitosas — un error nunca queda cacheado.

const CACHE_TTL_MS = 10 * 60 * 1000
const dashboardCache = new Map<AnalyticsPeriod, { data: SearchConsoleDashboard; expiresAt: number }>()

export async function getAdminSearchConsoleDashboard(
  period: AnalyticsPeriod
): Promise<SearchConsoleResult> {
  if (!isSearchConsoleConfigured()) return { ok: false, reason: 'not_configured' }

  const now = Date.now()
  const hit = dashboardCache.get(period)
  if (hit && hit.expiresAt > now) return { ok: true, data: hit.data }

  try {
    const data = await buildSearchConsoleDashboard(period)
    dashboardCache.set(period, { data, expiresAt: now + CACHE_TTL_MS })
    return { ok: true, data }
  } catch (err) {
    // Solo el mensaje (genérico) — nunca el objeto completo ni credenciales.
    console.error(
      '[admin-search-console] no se pudo consultar Search Console API:',
      err instanceof Error ? err.message : 'error desconocido'
    )
    return { ok: false, reason: 'gsc_error' }
  }
}

// SOLO PARA TESTS.
export function __resetSearchConsoleCacheForTests(): void {
  dashboardCache.clear()
}
