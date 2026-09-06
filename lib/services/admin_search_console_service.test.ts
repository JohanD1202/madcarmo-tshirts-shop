import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const h = vi.hoisted(() => ({
  isSearchConsoleConfigured: vi.fn(),
  runSearchAnalyticsQueries: vi.fn(),
}))

vi.mock('@/lib/analytics/google_search_console_client', () => ({
  isSearchConsoleConfigured: h.isSearchConsoleConfigured,
  runSearchAnalyticsQueries: h.runSearchAnalyticsQueries,
  SearchConsoleApiError: class SearchConsoleApiError extends Error {},
}))

const {
  getAdminSearchConsoleDashboard,
  buildSearchConsoleDashboard,
  isSearchConsoleDashboardEmpty,
  __resetSearchConsoleCacheForTests,
} = await import('./admin_search_console_service')

// --- fábricas de filas de searchAnalytics.query falsas ---

function totalsRows(clicks: number, impressions: number, ctr: number, position: number) {
  return [{ clicks, impressions, ctr, position }]
}

function dimRows(entries: [key: string, clicks: number, impressions: number, ctr: number, position: number][]) {
  return entries.map(([key, clicks, impressions, ctr, position]) => ({
    keys: [key],
    clicks,
    impressions,
    ctr,
    position,
  }))
}

function dateRows(points: [date: string, clicks: number, impressions: number][]) {
  return points.map(([date, clicks, impressions]) => ({ keys: [date], clicks, impressions }))
}

function fullResults() {
  return [
    totalsRows(100, 4000, 0.025, 12.3),
    dimRows([
      ['camiseta oversize', 40, 900, 0.044, 6.1],
      ['gorra negra', 25, 600, 0.041, 8.0],
      ['', 5, 50, 0.1, 3], // clave vacía -> se descarta
    ]),
    dimRows([
      ['https://madcarmo.com/', 50, 1200, 0.041, 5.5],
      ['https://madcarmo.com/camisetas', 30, 800, 0.0375, 9.2],
    ]),
    dimRows([
      ['DESKTOP', 60, 2400, 0.025, 11],
      ['MOBILE', 35, 1400, 0.025, 14],
      ['TABLET', 5, 200, 0.025, 20],
    ]),
    dateRows([
      ['2026-09-02', 40, 1500],
      ['2026-09-01', 30, 1200],
      ['fecha-mala', 9, 9],
    ]),
  ]
}

beforeEach(() => {
  __resetSearchConsoleCacheForTests()
  h.isSearchConsoleConfigured.mockReturnValue(true)
  h.runSearchAnalyticsQueries.mockReset()
})

afterEach(() => {
  vi.restoreAllMocks()
})

describe('getAdminSearchConsoleDashboard — configuración, errores y caché', () => {
  it('sin configurar: { ok:false, reason:"not_configured" } sin llamar a Search Console', async () => {
    h.isSearchConsoleConfigured.mockReturnValue(false)

    const result = await getAdminSearchConsoleDashboard('7d')

    expect(result).toEqual({ ok: false, reason: 'not_configured' })
    expect(h.runSearchAnalyticsQueries).not.toHaveBeenCalled()
  })

  it('Search Console falla: { ok:false, reason:"gsc_error" } y no filtra el detalle interno', async () => {
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {})
    h.runSearchAnalyticsQueries.mockRejectedValue(new Error('acceso denegado 403 clave-secreta-interna'))

    const result = await getAdminSearchConsoleDashboard('7d')

    expect(result).toEqual({ ok: false, reason: 'gsc_error' })
    expect(JSON.stringify(result)).not.toContain('clave-secreta-interna')
    expect(errorSpy).toHaveBeenCalled()
  })

  it('un fallo de Search Console NO lanza: la página puede seguir renderizando GA4', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.runSearchAnalyticsQueries.mockRejectedValue(new Error('boom'))

    // La promesa se resuelve (no rechaza) -> el Server Component no explota.
    await expect(getAdminSearchConsoleDashboard('30d')).resolves.toEqual({
      ok: false,
      reason: 'gsc_error',
    })
  })

  it('cachea por período: una segunda llamada dentro del TTL no vuelve a consultar', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    await getAdminSearchConsoleDashboard('7d')
    await getAdminSearchConsoleDashboard('7d')

    expect(h.runSearchAnalyticsQueries).toHaveBeenCalledTimes(1)
  })

  it('cachea POR período: 7d y 30d consultan por separado', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    await getAdminSearchConsoleDashboard('7d')
    await getAdminSearchConsoleDashboard('30d')

    expect(h.runSearchAnalyticsQueries).toHaveBeenCalledTimes(2)
  })

  it('un error no queda cacheado: el siguiente intento vuelve a consultar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {})
    h.runSearchAnalyticsQueries.mockRejectedValueOnce(new Error('temporal'))
    h.runSearchAnalyticsQueries.mockResolvedValueOnce(fullResults())

    const first = await getAdminSearchConsoleDashboard('7d')
    const second = await getAdminSearchConsoleDashboard('7d')

    expect(first).toEqual({ ok: false, reason: 'gsc_error' })
    expect(second.ok).toBe(true)
    expect(h.runSearchAnalyticsQueries).toHaveBeenCalledTimes(2)
  })
})

describe('buildSearchConsoleDashboard — rangos de fecha por período', () => {
  it.each([
    ['hoy', 0],
    ['7d', 6],
    ['30d', 29],
  ] as const)('%s -> 5 consultas con el MISMO rango YYYY-MM-DD (span %s días)', async (period, spanDays) => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    await buildSearchConsoleDashboard(period)

    const requests = h.runSearchAnalyticsQueries.mock.calls[0][0] as {
      startDate: string
      endDate: string
      dimensions?: string[]
      rowLimit?: number
    }[]

    expect(requests).toHaveLength(5)
    for (const req of requests) {
      expect(req.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(req.endDate).toMatch(/^\d{4}-\d{2}-\d{2}$/)
      expect(req.startDate).toBe(requests[0].startDate)
      expect(req.endDate).toBe(requests[0].endDate)
      const span = (Date.parse(req.endDate) - Date.parse(req.startDate)) / 86_400_000
      expect(span).toBe(spanDays)
    }

    // Forma de las 5 consultas: KPIs sin dimensiones + 4 desgloses.
    expect(requests[0].dimensions).toBeUndefined()
    expect(requests[1].dimensions).toEqual(['query'])
    expect(requests[2].dimensions).toEqual(['page'])
    expect(requests[3].dimensions).toEqual(['device'])
    expect(requests[4].dimensions).toEqual(['date'])
    expect(requests[1].rowLimit).toBe(20)
  })
})

describe('buildSearchConsoleDashboard — transformación', () => {
  it('KPIs: de la fila agregada sin dimensiones', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    const data = await buildSearchConsoleDashboard('7d')

    expect(data.kpis).toEqual({ clicks: 100, impressions: 4000, ctr: 0.025, position: 12.3 })
  })

  it('consultas: descarta la clave vacía y ordena por clics DESC', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    const data = await buildSearchConsoleDashboard('7d')

    expect(data.queries.map((r) => r.key)).toEqual(['camiseta oversize', 'gorra negra'])
    expect(data.queries[0]).toEqual({
      key: 'camiseta oversize',
      label: 'camiseta oversize',
      clicks: 40,
      impressions: 900,
      ctr: 0.044,
      position: 6.1,
    })
  })

  it('páginas: una fila por URL, ordenadas por clics DESC', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    const data = await buildSearchConsoleDashboard('7d')

    expect(data.pages.map((r) => r.key)).toEqual([
      'https://madcarmo.com/',
      'https://madcarmo.com/camisetas',
    ])
    expect(data.pages[0].clicks).toBe(50)
  })

  it('dispositivos: etiqueta legible (DESKTOP/MOBILE/TABLET -> Escritorio/Móvil/Tablet)', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    const data = await buildSearchConsoleDashboard('7d')

    expect(data.devices.map((r) => [r.key, r.label])).toEqual([
      ['DESKTOP', 'Escritorio'],
      ['MOBILE', 'Móvil'],
      ['TABLET', 'Tablet'],
    ])
  })

  it('serie temporal: descarta fechas inválidas y ordena ascendente', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())

    const data = await buildSearchConsoleDashboard('7d')

    expect(data.timeSeries.map((p) => p.date)).toEqual(['2026-09-01', '2026-09-02'])
    expect(data.timeSeries[1]).toEqual({ date: '2026-09-02', clicks: 40, impressions: 1500 })
  })

  it('resultados vacíos: DTO con ceros y isSearchConsoleDashboardEmpty = true', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue([[], [], [], [], []])

    const data = await buildSearchConsoleDashboard('hoy')

    expect(data.kpis).toEqual({ clicks: 0, impressions: 0, ctr: 0, position: 0 })
    expect(data.queries).toEqual([])
    expect(data.pages).toEqual([])
    expect(data.devices).toEqual([])
    expect(data.timeSeries).toEqual([])
    expect(isSearchConsoleDashboardEmpty(data)).toBe(true)
  })

  it('con datos: isSearchConsoleDashboardEmpty = false', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue(fullResults())
    const data = await buildSearchConsoleDashboard('7d')
    expect(isSearchConsoleDashboardEmpty(data)).toBe(false)
  })

  it('respuesta totalmente vacía de Google (sin arrays): no rompe, DTO vacío', async () => {
    h.runSearchAnalyticsQueries.mockResolvedValue([])

    const data = await buildSearchConsoleDashboard('7d')

    expect(isSearchConsoleDashboardEmpty(data)).toBe(true)
  })
})
