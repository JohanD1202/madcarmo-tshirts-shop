import { beforeEach, describe, expect, it, vi } from 'vitest'

// trackOrderAction: rastreo público de un pedido (referencia + cédula).
// Se mockean sus dos límites: la lectura (getOrderTracking -> RPC
// get_order_tracking) y el rate limit por IP (Fase 1 · H3). Ningún test
// hace red real.
const { getOrderTrackingMock, withIpRateLimitMock, checkRateLimitMock } = vi.hoisted(() => ({
  getOrderTrackingMock: vi.fn(),
  withIpRateLimitMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
}))

vi.mock('@/lib/services/orders_service', () => ({ getOrderTracking: getOrderTrackingMock }))
vi.mock('@/lib/security/rate_limit', () => ({
  withIpRateLimit: withIpRateLimitMock,
  checkRateLimit: checkRateLimitMock,
  RATE_LIMITED_MESSAGE: 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
}))

const { trackOrderAction } = await import('./order_tracking_actions')

const ORDER = { reference: 'ORD-000123', status: 'shipped', customer_email: 'a@b.com', items: [] }

beforeEach(() => {
  vi.clearAllMocks()
  withIpRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  getOrderTrackingMock.mockResolvedValue(ORDER)
})

describe('trackOrderAction', () => {
  it('referencia + cédula válidas -> devuelve el pedido', async () => {
    const result = await trackOrderAction('ORD-000123', '1020304050')
    expect(result).toEqual({ order: ORDER })
    expect(getOrderTrackingMock).toHaveBeenCalledWith('ORD-000123', '1020304050')
  })

  it('sin match -> mensaje genérico (no distingue referencia de cédula)', async () => {
    getOrderTrackingMock.mockResolvedValue(null)
    const result = await trackOrderAction('ORD-999999', '0000000000')
    expect('error' in result && result.error).toContain('No encontramos un pedido')
  })

  it('formato de referencia inválido -> ni siquiera consulta ni gasta rate limit', async () => {
    const result = await trackOrderAction('PEDIDO-1', '1020304050')
    expect('error' in result && result.error).toContain('formato')
    expect(withIpRateLimitMock).not.toHaveBeenCalled()
    expect(getOrderTrackingMock).not.toHaveBeenCalled()
  })

  it('rate limit por IP superado (Fase 1 · H3) -> error, NO consulta get_order_tracking', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 420 })

    const result = await trackOrderAction('ORD-000123', '1020304050')

    expect(withIpRateLimitMock).toHaveBeenCalledWith('track-order', 10, 600)
    expect(getOrderTrackingMock).not.toHaveBeenCalled()
    expect('error' in result && result.error).toContain('Demasiados intentos')
  })

  it('rate limit por referencia superado (Fase 2 · M1) -> error, NO consulta (aunque se roten IPs)', async () => {
    checkRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 3600 })

    const result = await trackOrderAction('ord-000123', '1020304050')

    expect(checkRateLimitMock).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'track-order-ref:ORD-000123', max: 5, windowSeconds: 3600 })
    )
    expect(getOrderTrackingMock).not.toHaveBeenCalled()
    expect('error' in result && result.error).toContain('Demasiados intentos')
  })

  it('un fallo interno de la consulta se traduce a mensaje genérico, no propaga detalles', async () => {
    getOrderTrackingMock.mockRejectedValue(new Error('boom postgres'))
    const result = await trackOrderAction('ORD-000123', '1020304050')
    expect('error' in result && result.error).not.toContain('boom')
  })
})
