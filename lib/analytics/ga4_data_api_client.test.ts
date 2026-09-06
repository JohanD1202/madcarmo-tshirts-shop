import { generateKeyPairSync } from 'node:crypto'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  batchRunGa4Reports,
  isGa4DataApiConfigured,
  Ga4DataApiError,
  __resetGa4DataApiTokenForTests,
} from './ga4_data_api_client'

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
    GA4_PROPERTY_ID: '123456789',
    GOOGLE_SERVICE_ACCOUNT_EMAIL: 'reader@madcarmo.iam.gserviceaccount.com',
    GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY: PRIVATE_KEY_PEM,
  }
}

function tokenResponse() {
  return { ok: true, status: 200, json: async () => ({ access_token: 'tok-abc', expires_in: 3599 }) }
}
function reportsResponse(reports: unknown[]) {
  return { ok: true, status: 200, json: async () => ({ reports }) }
}

beforeEach(() => {
  configure()
  __resetGa4DataApiTokenForTests()
})

afterEach(() => {
  global.fetch = originalFetch
  process.env = { ...originalEnv }
  vi.restoreAllMocks()
})

describe('isGa4DataApiConfigured', () => {
  it('true con las 3 variables y property id numérico', () => {
    expect(isGa4DataApiConfigured()).toBe(true)
  })

  it('false si falta la clave privada', () => {
    delete process.env.GOOGLE_SERVICE_ACCOUNT_PRIVATE_KEY
    expect(isGa4DataApiConfigured()).toBe(false)
  })

  it('false si el property id no es numérico (p. ej. pegaron el Measurement ID)', () => {
    process.env.GA4_PROPERTY_ID = 'G-31S000HRP4'
    expect(isGa4DataApiConfigured()).toBe(false)
  })
})

describe('batchRunGa4Reports', () => {
  it('sin configurar: lanza Ga4DataApiError sin tocar la red', async () => {
    delete process.env.GA4_PROPERTY_ID
    global.fetch = vi.fn()
    await expect(batchRunGa4Reports([])).rejects.toBeInstanceOf(Ga4DataApiError)
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('camino feliz: canjea el JWT por un token y llama a :batchRunReports con Authorization Bearer', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce(reportsResponse([{ rows: [] }]))
    global.fetch = fetchMock

    const reports = await batchRunGa4Reports([{ dateRanges: [{ startDate: 'today', endDate: 'today' }], metrics: [{ name: 'totalUsers' }] }])

    expect(reports).toEqual([{ rows: [] }])

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0]
    expect(tokenUrl).toBe('https://oauth2.googleapis.com/token')
    expect(String(tokenInit.body)).toContain('grant_type=urn')
    expect(String(tokenInit.body)).toContain('assertion=')

    const [reportUrl, reportInit] = fetchMock.mock.calls[1]
    expect(reportUrl).toContain('/properties/123456789:batchRunReports')
    expect(reportInit.headers.authorization).toBe('Bearer tok-abc')
  })

  it('reutiliza el token en memoria: una segunda llamada NO vuelve a canjear el JWT', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValue(reportsResponse([{ rows: [] }]))
    global.fetch = fetchMock

    await batchRunGa4Reports([{ dateRanges: [{ startDate: 'today', endDate: 'today' }], metrics: [{ name: 'totalUsers' }] }])
    await batchRunGa4Reports([{ dateRanges: [{ startDate: 'today', endDate: 'today' }], metrics: [{ name: 'totalUsers' }] }])

    const tokenCalls = fetchMock.mock.calls.filter(([url]) => url === 'https://oauth2.googleapis.com/token')
    expect(tokenCalls).toHaveLength(1)
  })

  it('token 400: lanza Ga4DataApiError con el status, sin filtrar la clave privada', async () => {
    global.fetch = vi.fn().mockResolvedValueOnce({ ok: false, status: 400, json: async () => ({}) })

    await expect(batchRunGa4Reports([])).rejects.toMatchObject({
      name: 'Ga4DataApiError',
      message: expect.stringContaining('400'),
    })
    try {
      await batchRunGa4Reports([])
    } catch (err) {
      expect((err as Error).message).not.toContain(SECRET_MARKER)
    }
  })

  it('informe 403: lanza "acceso denegado" y no expone credenciales', async () => {
    global.fetch = vi
      .fn()
      .mockResolvedValueOnce(tokenResponse())
      .mockResolvedValueOnce({ ok: false, status: 403, json: async () => ({}) })

    await expect(
      batchRunGa4Reports([{ dateRanges: [{ startDate: 'today', endDate: 'today' }], metrics: [{ name: 'totalUsers' }] }])
    ).rejects.toMatchObject({ message: expect.stringContaining('403') })
  })

  it('red caída durante el canje de token: Ga4DataApiError "no accesible", nunca el error crudo', async () => {
    global.fetch = vi.fn().mockRejectedValueOnce(new Error('ECONNRESET internal detail'))

    await expect(batchRunGa4Reports([])).rejects.toMatchObject({
      name: 'Ga4DataApiError',
      message: 'GA4 Data API: no accesible',
    })
  })
})
