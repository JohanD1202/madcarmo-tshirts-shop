import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  isGa4DataApiConfigured: vi.fn(),
  batchRunGa4Reports: vi.fn(),
}))

vi.mock('@/lib/analytics/ga4_data_api_client', () => ({
  isGa4DataApiConfigured: h.isGa4DataApiConfigured,
  batchRunGa4Reports: h.batchRunGa4Reports,
  Ga4DataApiError: class Ga4DataApiError extends Error {},
}))

const {
  getAdminAnalyticsDashboard,
  buildAnalyticsDashboard,
  isAnalyticsDashboardEmpty,
  __resetAnalyticsCacheForTests,
} = await import('./admin_analytics_service')

// --- fábricas de informes GA4 falsos (headers correctos: el servicio
//     resuelve las métricas por nombre) ---

function siteReport(users: number, sessions: number, revenue: number) {
  return {
    metricHeaders: [{ name: 'totalUsers' }, { name: 'sessions' }, { name: 'purchaseRevenue' }],
    rows: [{ metricValues: [{ value: String(users) }, { value: String(sessions) }, { value: String(revenue) }] }],
  }
}

function funnelReport(entries: Record<string, [events: number, users: number]>) {
  return {
    dimensionHeaders: [{ name: 'eventName' }],
    metricHeaders: [{ name: 'eventCount' }, { name: 'totalUsers' }],
    rows: Object.entries(entries).map(([name, [events, users]]) => ({
      dimensionValues: [{ value: name }],
      metricValues: [{ value: String(events) }, { value: String(users) }],
    })),
  }
}

function timeReport(points: [date: string, users: number, purchases: number, revenue: number][]) {
  return {
    dimensionHeaders: [{ name: 'date' }],
    metricHeaders: [{ name: 'totalUsers' }, { name: 'ecommercePurchases' }, { name: 'purchaseRevenue' }],
    rows: points.map(([date, users, purchases, revenue]) => ({
      dimensionValues: [{ value: date }],
      metricValues: [{ value: String(users) }, { value: String(purchases) }, { value: String(revenue) }],
    })),
  }
}

function productsReport(rows: [id: string, name: string, views: number, cart: number, purch: number][]) {
  return {
    dimensionHeaders: [{ name: 'itemId' }, { name: 'itemName' }],
    metricHeaders: [{ name: 'itemsViewed' }, { name: 'itemsAddedToCart' }, { name: 'itemsPurchased' }],
    rows: rows.map(([id, name, views, cart, purch]) => ({
      dimensionValues: [{ value: id }, { value: name }],
      metricValues: [{ value: String(views) }, { value: String(cart) }, { value: String(purch) }],
    })),
  }
}

function fullReports() {
  return [
    siteReport(120, 180, 3_500_000),
    funnelReport({
      view_item: [500, 300],
      add_to_cart: [120, 90],
      begin_checkout: [40, 35],
      purchase: [18, 16],
    }),
    timeReport([
      ['20260902', 40, 6, 1_000_000],
      ['20260901', 30, 4, 800_000],
      ['bad-date', 999, 999, 999],
    ]),
    productsReport([
      ['MDC-0001', 'Camiseta A', 200, 40, 8],
      ['MDC-0002', 'Camiseta B', 150, 60, 12],
      ['(not set)', '(not set)', 90, 1, 0],
    ]),
  ]
}

beforeEach(() => {
  __resetAnalyticsCacheForTests()
  h.isGa4DataApiConfigured.mockReturnValue(true)
  h.batchRunGa4Reports.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getAdminAnalyticsDashboard — autorización de configuración y errores', () => {
  it('sin configurar: devuelve { ok:false, reason:"not_configured" } sin llamar a GA4', async () => {
    h.isGa4DataApiConfigured.mockReturnValue(false)

    const result = await getAdminAnalyticsDashboard('7d')

    expect(result).toEqual({ ok: false, reason: 'not_configured' })
    expect(h.batchRunGa4Reports).not.toHaveBeenCalled()
  })

  it('GA4 falla: devuelve { ok:false, reason:"ga4_error" } y no filtra el detalle interno', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    h.batchRunGa4Reports.mockRejectedValue(new Error('token exchange 403 internal-detail'))

    const result = await getAdminAnalyticsDashboard('7d')

    expect(result).toEqual({ ok: false, reason: 'ga4_error' })
    expect(JSON.stringify(result)).not.toContain('internal-detail')
    expect(errorSpy).toHaveBeenCalled()
  })

  it('cachea por período: una segunda llamada dentro del TTL no vuelve a consultar GA4', async () => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())

    await getAdminAnalyticsDashboard('7d')
    await getAdminAnalyticsDashboard('7d')

    expect(h.batchRunGa4Reports).toHaveBeenCalledTimes(1)
  })

  it('cachea POR período: 7d y 30d consultan por separado', async () => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())

    await getAdminAnalyticsDashboard('7d')
    await getAdminAnalyticsDashboard('30d')

    expect(h.batchRunGa4Reports).toHaveBeenCalledTimes(2)
  })
})

describe('buildAnalyticsDashboard — períodos', () => {
  it.each([
    ['hoy', 'today', 'today'],
    ['7d', '6daysAgo', 'today'],
    ['30d', '29daysAgo', 'today'],
  ] as const)('%s -> dateRanges %s..%s en TODOS los informes', async (period, startDate, endDate) => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())

    await buildAnalyticsDashboard(period)

    const requests = h.batchRunGa4Reports.mock.calls[0][0] as { dateRanges: unknown[] }[]
    expect(requests).toHaveLength(4)
    for (const req of requests) {
      expect(req.dateRanges).toEqual([{ startDate, endDate }])
    }
  })
})

describe('buildAnalyticsDashboard — transformación', () => {
  it('KPIs: usuarios/sesiones/ingresos del informe de sitio; vistas/carrito/checkout/compras del informe de eventos', async () => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())

    const data = await buildAnalyticsDashboard('7d')

    expect(data.kpis).toEqual({
      users: 120,
      sessions: 180,
      revenue: 3_500_000,
      productViews: 500,
      addToCarts: 120,
      checkouts: 40,
      purchases: 18,
    })
  })

  it('embudo: 4 pasos en orden, con recuento de eventos Y de usuarios separados', async () => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())

    const data = await buildAnalyticsDashboard('7d')

    expect(data.funnel.map((s) => s.key)).toEqual(['view_item', 'add_to_cart', 'begin_checkout', 'purchase'])
    expect(data.funnel[0]).toMatchObject({ events: 500, users: 300 })
    expect(data.funnel[3]).toMatchObject({ events: 18, users: 16 })
  })

  it('serie temporal: descarta fechas inválidas y ordena ascendente por fecha', async () => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())

    const data = await buildAnalyticsDashboard('7d')

    expect(data.timeSeries.map((p) => p.date)).toEqual(['20260901', '20260902'])
    expect(data.timeSeries[1]).toEqual({ date: '20260902', users: 40, purchases: 6, revenue: 1_000_000 })
  })

  it('productos: excluye "(not set)" y conserva vistas/añadidos/compras por fila', async () => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())

    const data = await buildAnalyticsDashboard('7d')

    expect(data.topProducts.map((p) => p.itemId)).toEqual(['MDC-0001', 'MDC-0002'])
    expect(data.topProducts[1]).toEqual({
      itemId: 'MDC-0002',
      itemName: 'Camiseta B',
      views: 150,
      addToCarts: 60,
      purchases: 12,
    })
  })

  it('informes vacíos: DTO con ceros y isAnalyticsDashboardEmpty = true', async () => {
    h.batchRunGa4Reports.mockResolvedValue([
      siteReport(0, 0, 0),
      funnelReport({}),
      timeReport([]),
      productsReport([]),
    ])

    const data = await buildAnalyticsDashboard('hoy')

    expect(data.kpis.users).toBe(0)
    expect(data.funnel).toHaveLength(4)
    expect(data.funnel.every((s) => s.events === 0 && s.users === 0)).toBe(true)
    expect(isAnalyticsDashboardEmpty(data)).toBe(true)
  })

  it('con datos: isAnalyticsDashboardEmpty = false', async () => {
    h.batchRunGa4Reports.mockResolvedValue(fullReports())
    const data = await buildAnalyticsDashboard('7d')
    expect(isAnalyticsDashboardEmpty(data)).toBe(false)
  })
})
