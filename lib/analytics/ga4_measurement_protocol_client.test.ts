import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { sendGa4MeasurementEvent } from './ga4_measurement_protocol_client'

const originalFetch = global.fetch
const originalEnv = { ...process.env }

function payload() {
  return {
    client_id: 'client-1',
    events: [{ name: 'purchase', params: { transaction_id: 'ORD-000001', currency: 'COP', value: 100, items: [] } }],
  }
}

beforeEach(() => {
  process.env = { ...originalEnv, GA4_MP_API_SECRET: 'secret-123' }
  delete process.env.GA4_MP_DEBUG
})

afterEach(() => {
  global.fetch = originalFetch
  process.env = { ...originalEnv }
  vi.restoreAllMocks()
})

// Cliente best-effort: NUNCA debe lanzar, sin importar qué pase con la red
// o la configuración — esto es lo único que garantiza que un fallo de GA4
// no pueda propagarse hasta el flujo de Wompi (ver wompi_payment_service.ts).
describe('sendGa4MeasurementEvent', () => {
  it('sin GA4_MP_API_SECRET: no llama a fetch, devuelve ok:false, no lanza', async () => {
    delete process.env.GA4_MP_API_SECRET
    global.fetch = vi.fn()

    const result = await sendGa4MeasurementEvent(payload())

    expect(result).toEqual({ ok: false, reason: 'MISSING_API_SECRET' })
    expect(global.fetch).not.toHaveBeenCalled()
  })

  it('camino feliz: llama a /mp/collect con measurement_id + api_secret en la URL y el payload en el body', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => null })
    global.fetch = fetchMock

    const result = await sendGa4MeasurementEvent(payload())

    expect(result).toEqual({ ok: true })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toContain('https://www.google-analytics.com/mp/collect')
    expect(url).toContain('measurement_id=')
    expect(url).toContain('api_secret=secret-123')
    expect(JSON.parse(init.body)).toEqual(payload())
  })

  it('el API secret nunca aparece en el resultado devuelto', async () => {
    global.fetch = vi.fn().mockResolvedValue({ ok: true, status: 204, json: async () => null })

    const result = await sendGa4MeasurementEvent(payload())

    expect(JSON.stringify(result)).not.toContain('secret-123')
  })

  it('GA4_MP_DEBUG=true: usa el endpoint de validación y devuelve validationMessages', async () => {
    process.env.GA4_MP_DEBUG = 'true'
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, json: async () => ({ validationMessages: [] }) })
    global.fetch = fetchMock

    const result = await sendGa4MeasurementEvent(payload())

    expect(fetchMock.mock.calls[0][0]).toContain('/debug/mp/collect')
    expect(result).toEqual({ ok: true, debug: { validationMessages: [] } })
  })

  it('fetch rechaza (red caída): se captura, devuelve ok:false, nunca lanza', async () => {
    global.fetch = vi.fn().mockRejectedValue(new Error('network down'))

    const result = await sendGa4MeasurementEvent(payload())

    expect(result).toEqual({ ok: false, reason: 'FETCH_FAILED' })
  })

  it('fetch se aborta por timeout (3s): se captura, devuelve ok:false, nunca lanza', async () => {
    vi.useFakeTimers()
    global.fetch = vi.fn().mockImplementation((_url: string, init: { signal: AbortSignal }) => {
      return new Promise((_resolve, reject) => {
        init.signal.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')))
      })
    })

    const pending = sendGa4MeasurementEvent(payload())
    await vi.advanceTimersByTimeAsync(3100)
    const result = await pending

    expect(result).toEqual({ ok: false, reason: 'FETCH_FAILED' })
    vi.useRealTimers()
  })
})
