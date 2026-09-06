import {
  batchRunGa4Reports,
  isGa4DataApiConfigured,
  type Ga4Report,
  type Ga4Row,
  type Ga4ReportRequest,
  type Ga4DateRange,
} from '@/lib/analytics/ga4_data_api_client'

// SOLO SERVIDOR. Punto ÚNICO de consulta de GA4 Data API para el panel
// Admin → Analytics: una sola llamada batch (4 informes) por período,
// cacheada 10 min en memoria del proceso. Ningún componente consulta GA4
// por su cuenta — todos reciben el DTO ya transformado.
//
// No modifica nada del tracking existente: solo LEE informes agregados de
// la propiedad GA4 (los eventos view_item / add_to_cart / begin_checkout /
// purchase que Madcarmo ya envía).

export type AnalyticsPeriod = 'hoy' | '7d' | '30d'

export const ANALYTICS_PERIODS: AnalyticsPeriod[] = ['hoy', '7d', '30d']

export const ANALYTICS_PERIOD_LABELS: Record<AnalyticsPeriod, string> = {
  hoy: 'Hoy',
  '7d': 'Últimos 7 días',
  '30d': 'Últimos 30 días',
}

export function isAnalyticsPeriod(value: unknown): value is AnalyticsPeriod {
  return value === 'hoy' || value === '7d' || value === '30d'
}

// Rangos relativos de GA4. "Hoy" = solo hoy; 7d/30d = ventana móvil que
// INCLUYE hoy (6/29 días atrás → hoy = 7/30 días naturales).
const PERIOD_DATE_RANGE: Record<AnalyticsPeriod, Ga4DateRange> = {
  hoy: { startDate: 'today', endDate: 'today' },
  '7d': { startDate: '6daysAgo', endDate: 'today' },
  '30d': { startDate: '29daysAgo', endDate: 'today' },
}

// Eventos del embudo, en orden. Las claves son los eventName reales que
// Madcarmo ya envía (ver lib/analytics/ga4_dataclayer.ts + purchase por
// Measurement Protocol).
const FUNNEL_STEPS: { key: string; label: string }[] = [
  { key: 'view_item', label: 'Vio producto' },
  { key: 'add_to_cart', label: 'Añadió al carrito' },
  { key: 'begin_checkout', label: 'Inició checkout' },
  { key: 'purchase', label: 'Compró' },
]

// ---- DTO que consume la página ----

export type AnalyticsKpis = {
  users: number
  sessions: number
  productViews: number // eventCount de view_item
  addToCarts: number // eventCount de add_to_cart
  checkouts: number // eventCount de begin_checkout
  purchases: number // eventCount de purchase
  revenue: number // purchaseRevenue (COP)
}

export type AnalyticsFunnelStep = {
  key: string
  label: string
  events: number
  users: number
}

export type AnalyticsTimePoint = {
  date: string // 'YYYYMMDD' (formato date de GA4)
  users: number
  purchases: number
  revenue: number
}

export type AnalyticsProductRow = {
  itemId: string
  itemName: string
  views: number
  addToCarts: number
  purchases: number
}

export type AnalyticsDashboard = {
  period: AnalyticsPeriod
  kpis: AnalyticsKpis
  funnel: AnalyticsFunnelStep[]
  timeSeries: AnalyticsTimePoint[]
  topProducts: AnalyticsProductRow[]
}

export type AnalyticsResult =
  | { ok: true; data: AnalyticsDashboard }
  | { ok: false; reason: 'not_configured' | 'ga4_error' }

// ---- Helpers de lectura de informes ----

function metricIndex(report: Ga4Report, name: string): number {
  return report.metricHeaders?.findIndex((h) => h.name === name) ?? -1
}

function cellNumber(row: Ga4Row | undefined, index: number): number {
  if (index < 0) return 0
  const raw = row?.metricValues?.[index]?.value
  const n = raw == null ? 0 : Number(raw)
  return Number.isFinite(n) ? n : 0
}

function firstRowMetric(report: Ga4Report, name: string): number {
  return cellNumber(report.rows?.[0], metricIndex(report, name))
}

// ---- Construcción de los 4 informes ----

function buildReportRequests(period: AnalyticsPeriod): Ga4ReportRequest[] {
  const dateRanges = [PERIOD_DATE_RANGE[period]]
  const funnelEventNames = FUNNEL_STEPS.map((s) => s.key)

  return [
    // 1) KPIs de sitio (fila única).
    {
      dateRanges,
      metrics: [
        { name: 'totalUsers' },
        { name: 'sessions' },
        { name: 'purchaseRevenue' },
      ],
    },
    // 2) Embudo: eventCount + usuarios por evento.
    {
      dateRanges,
      dimensions: [{ name: 'eventName' }],
      metrics: [{ name: 'eventCount' }, { name: 'totalUsers' }],
      dimensionFilter: {
        filter: { fieldName: 'eventName', inListFilter: { values: funnelEventNames } },
      },
    },
    // 3) Serie temporal diaria.
    {
      dateRanges,
      dimensions: [{ name: 'date' }],
      metrics: [{ name: 'totalUsers' }, { name: 'ecommercePurchases' }, { name: 'purchaseRevenue' }],
      orderBys: [{ dimension: { dimensionName: 'date' } }],
      keepEmptyRows: true,
    },
    // 4) Productos más vistos (Top 20 por vistas; reordenar por otra
    //    métrica se hace en presentación sobre esas 20 filas).
    {
      dateRanges,
      dimensions: [{ name: 'itemId' }, { name: 'itemName' }],
      metrics: [{ name: 'itemsViewed' }, { name: 'itemsAddedToCart' }, { name: 'itemsPurchased' }],
      orderBys: [{ metric: { metricName: 'itemsViewed' }, desc: true }],
      limit: 20,
    },
  ]
}

function transformDashboard(period: AnalyticsPeriod, reports: Ga4Report[]): AnalyticsDashboard {
  const [siteReport, funnelReport, timeReport, productsReport] = [
    reports[0] ?? {},
    reports[1] ?? {},
    reports[2] ?? {},
    reports[3] ?? {},
  ]

  // Embudo: mapa eventName → { events, users } a partir del informe 2.
  const eventCountIdx = metricIndex(funnelReport, 'eventCount')
  const eventUsersIdx = metricIndex(funnelReport, 'totalUsers')
  const byEvent = new Map<string, { events: number; users: number }>()
  for (const row of funnelReport.rows ?? []) {
    const name = row.dimensionValues?.[0]?.value ?? ''
    byEvent.set(name, {
      events: cellNumber(row, eventCountIdx),
      users: cellNumber(row, eventUsersIdx),
    })
  }

  const funnel: AnalyticsFunnelStep[] = FUNNEL_STEPS.map((step) => ({
    key: step.key,
    label: step.label,
    events: byEvent.get(step.key)?.events ?? 0,
    users: byEvent.get(step.key)?.users ?? 0,
  }))

  const kpis: AnalyticsKpis = {
    users: firstRowMetric(siteReport, 'totalUsers'),
    sessions: firstRowMetric(siteReport, 'sessions'),
    revenue: firstRowMetric(siteReport, 'purchaseRevenue'),
    productViews: byEvent.get('view_item')?.events ?? 0,
    addToCarts: byEvent.get('add_to_cart')?.events ?? 0,
    checkouts: byEvent.get('begin_checkout')?.events ?? 0,
    purchases: byEvent.get('purchase')?.events ?? 0,
  }

  // Serie temporal.
  const tUsers = metricIndex(timeReport, 'totalUsers')
  const tPurch = metricIndex(timeReport, 'ecommercePurchases')
  const tRev = metricIndex(timeReport, 'purchaseRevenue')
  const timeSeries: AnalyticsTimePoint[] = (timeReport.rows ?? [])
    .map((row) => ({
      date: row.dimensionValues?.[0]?.value ?? '',
      users: cellNumber(row, tUsers),
      purchases: cellNumber(row, tPurch),
      revenue: cellNumber(row, tRev),
    }))
    .filter((point) => /^\d{8}$/.test(point.date))
    .sort((a, b) => a.date.localeCompare(b.date))

  // Productos.
  const pViews = metricIndex(productsReport, 'itemsViewed')
  const pCart = metricIndex(productsReport, 'itemsAddedToCart')
  const pPurch = metricIndex(productsReport, 'itemsPurchased')
  const topProducts: AnalyticsProductRow[] = (productsReport.rows ?? [])
    .map((row) => ({
      itemId: row.dimensionValues?.[0]?.value ?? '',
      itemName: row.dimensionValues?.[1]?.value ?? '',
      views: cellNumber(row, pViews),
      addToCarts: cellNumber(row, pCart),
      purchases: cellNumber(row, pPurch),
    }))
    .filter((p) => p.itemId !== '' && p.itemId !== '(not set)')

  return { period, kpis, funnel, timeSeries, topProducts }
}

export function isAnalyticsDashboardEmpty(data: AnalyticsDashboard): boolean {
  const { kpis, funnel, timeSeries, topProducts } = data
  const anyKpi =
    kpis.users > 0 ||
    kpis.sessions > 0 ||
    kpis.productViews > 0 ||
    kpis.addToCarts > 0 ||
    kpis.checkouts > 0 ||
    kpis.purchases > 0 ||
    kpis.revenue > 0
  return !(
    anyKpi ||
    funnel.some((s) => s.events > 0 || s.users > 0) ||
    timeSeries.some((p) => p.users > 0 || p.purchases > 0 || p.revenue > 0) ||
    topProducts.length > 0
  )
}

// Consulta cruda a GA4 (sin caché) — usada por getAdminAnalyticsDashboard y
// por los tests. Lanza Ga4DataApiError si GA4 no responde.
export async function buildAnalyticsDashboard(period: AnalyticsPeriod): Promise<AnalyticsDashboard> {
  const reports = await batchRunGa4Reports(buildReportRequests(period))
  return transformDashboard(period, reports)
}

// ---- Caché en memoria del proceso (10 min por período) ----
// Simple a propósito (mismo criterio que la memoización de
// lib/analytics/ga4_identity.ts y el token de ga4_data_api_client.ts): no
// hace falta infraestructura de caché compartida para un panel de admin.
// Por instancia serverless; se recalcula al expirar o al reiniciar.

const CACHE_TTL_MS = 10 * 60 * 1000
const dashboardCache = new Map<AnalyticsPeriod, { data: AnalyticsDashboard; expiresAt: number }>()

export async function getAdminAnalyticsDashboard(period: AnalyticsPeriod): Promise<AnalyticsResult> {
  if (!isGa4DataApiConfigured()) return { ok: false, reason: 'not_configured' }

  const now = Date.now()
  const hit = dashboardCache.get(period)
  if (hit && hit.expiresAt > now) return { ok: true, data: hit.data }

  try {
    const data = await buildAnalyticsDashboard(period)
    dashboardCache.set(period, { data, expiresAt: now + CACHE_TTL_MS })
    return { ok: true, data }
  } catch (err) {
    // Solo el mensaje (genérico) — nunca el objeto completo ni credenciales.
    console.error(
      '[admin-analytics] no se pudo consultar GA4 Data API:',
      err instanceof Error ? err.message : 'error desconocido'
    )
    return { ok: false, reason: 'ga4_error' }
  }
}

// SOLO PARA TESTS.
export function __resetAnalyticsCacheForTests(): void {
  dashboardCache.clear()
}
