import { beforeEach, describe, expect, it, vi } from 'vitest'

// lib/security/rate_limit: helper de rate limiting distribuido (respaldado
// por la RPC public.rate_limit_hit). Se mockean sus dos límites: next/headers
// (para la IP) y el cliente service_role (createAdminClient). Ningún test
// hace red real.
const { headersMock, singleMock, rpcMock, createAdminClientMock } = vi.hoisted(() => {
  const singleMock = vi.fn()
  const rpcMock = vi.fn(() => ({ single: singleMock }))
  return {
    headersMock: vi.fn(),
    singleMock,
    rpcMock,
    createAdminClientMock: vi.fn(() => ({ rpc: rpcMock })),
  }
})

vi.mock('next/headers', () => ({ headers: headersMock }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const { checkRateLimit, withIpRateLimit, getClientIp, RATE_LIMITED_MESSAGE } = await import('./rate_limit')

function headerBag(map: Record<string, string>) {
  return { get: (k: string) => map[k.toLowerCase()] ?? null }
}

beforeEach(() => {
  vi.clearAllMocks()
  headersMock.mockResolvedValue(headerBag({ 'x-forwarded-for': '203.0.113.7, 10.0.0.1' }))
  singleMock.mockResolvedValue({ data: { allowed: true, hit_count: 1, retry_after_seconds: 0 }, error: null })
})

describe('getClientIp', () => {
  it('toma el primer valor de x-forwarded-for', async () => {
    expect(await getClientIp()).toBe('203.0.113.7')
  })

  it('cae a x-real-ip si no hay x-forwarded-for', async () => {
    headersMock.mockResolvedValue(headerBag({ 'x-real-ip': '198.51.100.9' }))
    expect(await getClientIp()).toBe('198.51.100.9')
  })

  it('"unknown" si no hay cabeceras ni contexto de request', async () => {
    headersMock.mockRejectedValue(new Error('fuera de request'))
    expect(await getClientIp()).toBe('unknown')
  })
})

describe('checkRateLimit', () => {
  it('permite cuando la RPC dice allowed=true', async () => {
    const r = await checkRateLimit({ key: 'k', max: 5, windowSeconds: 60 })
    expect(r).toEqual({ allowed: true, retryAfterSeconds: 0 })
    expect(rpcMock).toHaveBeenCalledWith('rate_limit_hit', { p_key: 'k', p_max: 5, p_window_seconds: 60 })
  })

  it('bloquea cuando la RPC dice allowed=false y propaga retry_after', async () => {
    singleMock.mockResolvedValue({ data: { allowed: false, hit_count: 6, retry_after_seconds: 42 }, error: null })
    const r = await checkRateLimit({ key: 'k', max: 5, windowSeconds: 60 })
    expect(r).toEqual({ allowed: false, retryAfterSeconds: 42 })
  })

  it('RPC con error + failOpen (default) -> PERMITE', async () => {
    singleMock.mockResolvedValue({ data: null, error: { message: 'rpc caída' } })
    const r = await checkRateLimit({ key: 'k', max: 5, windowSeconds: 60 })
    expect(r.allowed).toBe(true)
  })

  it('RPC con error + failOpen:false -> BLOQUEA', async () => {
    singleMock.mockResolvedValue({ data: null, error: { message: 'rpc caída' } })
    const r = await checkRateLimit({ key: 'k', max: 5, windowSeconds: 60, failOpen: false })
    expect(r.allowed).toBe(false)
    expect(r.retryAfterSeconds).toBe(60)
  })

  it('excepción inesperada + failOpen:false -> BLOQUEA', async () => {
    createAdminClientMock.mockImplementationOnce(() => {
      throw new Error('sin env')
    })
    const r = await checkRateLimit({ key: 'k', max: 5, windowSeconds: 60, failOpen: false })
    expect(r.allowed).toBe(false)
  })
})

describe('withIpRateLimit', () => {
  it('arma la key como `name:ip`', async () => {
    await withIpRateLimit('checkout-prepare', 12, 600)
    expect(rpcMock).toHaveBeenCalledWith('rate_limit_hit', {
      p_key: 'checkout-prepare:203.0.113.7',
      p_max: 12,
      p_window_seconds: 600,
    })
  })
})

it('RATE_LIMITED_MESSAGE es un texto genérico (no revela el límite)', () => {
  expect(RATE_LIMITED_MESSAGE).toMatch(/Demasiados intentos/)
})
