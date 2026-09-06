import { generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  runSearchAnalyticsQueries,
  isSearchConsoleConfigured,
  SearchConsoleApiError,
  __resetSearchConsoleTokenForTests,
  type SearchAnalyticsQueryRequest,
} from './google_search_console_client'

const originalFetch = global.fetch
const originalEnv = { ...process.env }

// Par RSA real: firmar el JWT de la cuenta de servicio necesita una clave
// PEM válida (no se puede mockear node:crypto de forma limpia acá).
const { privateKey } = generateKeyPairSync('rsa', { modulusLength: 2048 })
const PRIVATE_KEY_PEM = privateKey.export({ type: 'pkcs8', format: 'pem' }).toString()
const SECRET_MARKER = PRIVATE_KEY_PEM.split('\n')[1] // un trozo del cuerpo de la clave

function configure() {
  process.env = {
    ...originalEnv,
    GOOGLE_SEARCH_CONSOLE_SITE_URL: 'sc-domain:madcarmo.com',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'reader@madcarmo.iam.gserviceaccount.com',
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: PRIVATE_KEY_PEM,
  }
}

function tokenResponse() {
  return { ok: true, status: 200, json: async () => ({ access_token: 'tok-abc', expires_in: 3599 }) }
}
function rowsResponse(rows: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ rows }) }
}
const query: SearchAnalyticsQueryRequest = {
  startDate: '2026-08-01',
  endDate: '2026-08-07',
  dimensions: ['query'],
}

beforeEach(() => {
  configure()
  __resetSearchConsoleTokenForTests()
})

afterEach(() => {
  global.fetch = originalFetch
  process.env = { ...originalEnv }
  vi.restoreAllMocks()
})

describe('isSearchConsoleConfigured', () => {
  it('true con las 3 variables y site url de dominio válida', () => {
    expect(isSearchConsoleConfigured()).toBe(true)
  })

  it('true también con propiedad de prefijo de URL', () => {
    process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL = 'https://madcarmo.com/'
    expect(isSearchConsoleConfigured()).toBe(true)
  })

  it('false si falta la clave privada', () => {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
    expect(isSearchConsoleConfigured()).toBe(false)
  })

  it('false si falta la site url', () => {
    delete process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL
    expect(isSearchConsoleConfigured()).toBe(false)
  })

  it('false si la site url tiene formato inválido (sin sc-domain: ni esquema http)', () => {
    process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL = 'madcarmo.com'
    expect(isSearchConsoleConfigured()).toBe(false)
  })
})

describe('runSearchAnalyticsQueries', () => {
  it('sin configurar: lanza SearchConsoleApiError sin tocar la red', async () => {
    delete process.env.GOOGLE_SEARCH_CONSOLE_SITE_URL
    global.fetch = vi.fn()
    await expect(runSearchAnalyticsQueries([query])).rejects.toBeInstanceOf(SearchConsoleApiError)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('camino feliz: canjea el JWT y llama a :searchAnalytics/query con Authorization Bearer y la site url codificada', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(rowsResponse([{ keys: ['x'], clicks: 3 }]))
    global.fetch = fetchMock

    const results = await runSearchAnalyticsQueries([query])

    expect(results).toEqual([[{ keys: ['x'], clicks: 3 }]])

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token')
    expect(String(tokenInit.body)).toContain('grant_type=urn')
    expect(String(tokenInit.body)).toContain('assertion=')

    const [queryUrl, queryInit] = fetchMock.mock.calls[1]
    expect(queryUrl).toBe(
      'https://searchconsole.googleapis.com/webmasters/v3/sites/sc-domain%3Amadcarmo.com/searchAnalytics/query'
    )
    expect(queryInit.headers.authorization).toBe('Bearer tok-abc')
  })

  it('varias consultas: un solo canje de token y N llamadas a la Data API', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValue(rowsResponse([]))
    global.fetch = fetchMock

    const results = await runSearchAnalyticsQueries([query, query, query])

    expect(results).toHaveLength(3)
    const tokenCalls = fetchMock.mock.calls.filter(([url]) => url === 'https://oauth2.googleapis.com/token')
    expect(tokenCalls).toHaveLength(1)
    expect(fetchMock).toHaveBeenCalledTimes(4) // 1 token + 3 queries
  })

  it('reutiliza el token en memoria entre invocaciones distintas', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValue(rowsResponse([]))
    global.fetch = fetchMock

    await runSearchAnalyticsQueries([query])
    await runSearchAnalyticsQueries([query])

    const tokenCalls = fetchMock.mock.calls.filter(([url]) => url === 'https://oauth2.googleapis.com/token')
    expect(tokenCalls).toHaveLength(1)
  })

  it('token 400: SearchConsoleApiError con el status, sin filtrar la clave privada', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) })

    await expect(runSearchAnalyticsQueries([query])).rejects.toMatchObject({
      name: 'SearchConsoleApiError',
      message: expect.stringContaining('400'),
    })
    try {
      await runSearchAnalyticsQueries([query])
    } catch (err) {
      expect((err as Error).message).not.toContain(SECRET_MARKER)
    }
  })

  it('consulta 401: "acceso denegado (401)"', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce({ ok: false, status: 401, json: async () => ({}) })

    await expect(runSearchAnalyticsQueries([query])).rejects.toMatchObject({
      message: expect.stringContaining('401'),
    })
  })

  it('consulta 403 (API deshabilitada o service account sin acceso a la propiedad): "acceso denegado (403)"', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) })

    await expect(runSearchAnalyticsQueries([query])).rejects.toMatchObject({
      message: expect.stringContaining('403'),
    })
  })

  it('consulta 429: "límite de cuota (429)"', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce({ ok: false, status: 429, json: async () => ({}) })

    await expect(runSearchAnalyticsQueries([query])).rejects.toMatchObject({
      name: 'SearchConsoleApiError',
      message: expect.stringContaining('429'),
    })
  })

  it('consulta 500: "respondió 500"', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce({ ok: false, status: 500, json: async () => ({}) })

    await expect(runSearchAnalyticsQueries([query])).rejects.toMatchObject({
      message: expect.stringContaining('500'),
    })
  })

  it('red caída durante el canje de token: "no accesible", nunca el error crudo', async () => {
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('ECONNRESET internal detail'))

    await expect(runSearchAnalyticsQueries([query])).rejects.toMatchObject({
      name: 'SearchConsoleApiError',
      message: 'Search Console API: no accesible',
    })
  })

  it('respuesta 200 con cuerpo no-JSON: degrada a lista de filas vacía (no lanza)', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: async () => {
          throw new Error('not json')
        },
      })

    await expect(runSearchAnalyticsQueries([query])).resolves.toEqual([[]])
  })
})
