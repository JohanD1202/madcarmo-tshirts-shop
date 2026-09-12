import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Gate de consentimiento: por defecto "aceptado" para que los tests de
// captura sigan aplicando; el bloque "gate de consentimiento" lo alterna.
const { hasAnalyticsConsentMock } = vi.hoisted(() => ({ hasAnalyticsConsentMock: vi.fn(() => true) }))
vi.mock('@/lib/consent/consent_store', () => ({
  hasAnalyticsConsent: hasAnalyticsConsentMock,
}))

const {
  __resetGa4IdentityCacheForTests,
  getGa4Identity,
  parseClientIdFromGaCookie,
  parseSessionIdFromGaSessionCookie,
} = await import('./ga4_identity')

// Captura best-effort de client_id/session_id — ver cabecera de
// ga4_identity.ts para las garantías ("nunca lanza", "nunca bloquea",
// "preferible perder atribución que guardar un valor incorrecto").

function stubBrowser(opts: { gtag?: unknown; cookie?: string } = {}) {
  ;(globalThis as { window?: unknown }).window = opts.gtag !== undefined ? { gtag: opts.gtag } : {}
  ;(globalThis as { document?: unknown }).document = { cookie: opts.cookie ?? '' }
}

beforeEach(() => {
  __resetGa4IdentityCacheForTests()
  hasAnalyticsConsentMock.mockReturnValue(true)
})

afterEach(() => {
  vi.useRealTimers()
  ;(globalThis as { window?: unknown }).window = undefined
  ;(globalThis as { document?: unknown }).document = undefined
})

describe('getGa4Identity — vía gtag (primaria)', () => {
  it('gtag disponible: resuelve client_id y session_id vía gtag("get", ...)', async () => {
    const gtag = vi.fn((...args: unknown[]) => {
      const [command, , field, callback] = args as [string, string, string, (v: string) => void]
      if (command !== 'get') return
      if (field === 'client_id') callback('123456789.987654321')
      if (field === 'session_id') callback('1700000000')
    })
    stubBrowser({ gtag })

    const result = await getGa4Identity()

    expect(result).toEqual({ clientId: '123456789.987654321', sessionId: '1700000000' })
  })

  it('memoiza la promesa: una segunda llamada NO vuelve a invocar gtag', async () => {
    const gtag = vi.fn((...args: unknown[]) => {
      const [, , field, callback] = args as [string, string, string, (v: string) => void]
      callback(field === 'client_id' ? 'id.1' : 'sess-1')
    })
    stubBrowser({ gtag })

    await getGa4Identity()
    await getGa4Identity()

    expect(gtag).toHaveBeenCalledTimes(2) // client_id + session_id, UNA sola vez cada uno
  })

  it('timeout de gtag (callback que nunca responde): resuelve null sin colgar el checkout', async () => {
    vi.useFakeTimers()
    const gtag = vi.fn() // nunca llama al callback
    stubBrowser({ gtag })

    const pending = getGa4Identity()
    await vi.advanceTimersByTimeAsync(900)
    const result = await pending

    expect(result).toEqual({ clientId: null, sessionId: null })
  })

  it('gtag lanza síncronamente: se captura y resuelve null (fallback a cookies)', async () => {
    const gtag = vi.fn(() => {
      throw new Error('boom')
    })
    stubBrowser({ gtag, cookie: '' })

    const result = await getGa4Identity()

    expect(result).toEqual({ clientId: null, sessionId: null })
  })
})

describe('getGa4Identity — fallback a cookies (gtag ausente)', () => {
  it('sin window.gtag: recupera client_id desde _ga y session_id desde _ga_<measurement-id>', async () => {
    stubBrowser({
      cookie: '_ga=GA1.2.123456789.1700000000; _ga_31S000HRP4=GS1.1.1700000500.3.1.1700000600.0.0.0',
    })

    const result = await getGa4Identity()

    expect(result.clientId).toBe('123456789.1700000000')
    expect(result.sessionId).toBe('1700000500')
  })

  it('cookie de sesión con formato GS2 (clave$valor): también se reconoce', async () => {
    stubBrowser({ cookie: '_ga_31S000HRP4=GS2.1.s1700000900$o2$g1$t1700000950' })

    const result = await getGa4Identity()

    expect(result.sessionId).toBe('1700000900')
  })

  it('cookie de sesión con formato irreconocible: sessionId null (nunca se adivina)', async () => {
    stubBrowser({ cookie: '_ga_31S000HRP4=ALGO-COMPLETAMENTE-DISTINTO' })

    const result = await getGa4Identity()

    expect(result.sessionId).toBeNull()
  })

  it('sin cookies en absoluto: ambos null, sin lanzar', async () => {
    stubBrowser({ cookie: '' })

    const result = await getGa4Identity()

    expect(result).toEqual({ clientId: null, sessionId: null })
  })

  it('SSR (sin window): resuelve null de inmediato, nunca lanza', async () => {
    ;(globalThis as { window?: unknown }).window = undefined

    const result = await getGa4Identity()

    expect(result).toEqual({ clientId: null, sessionId: null })
  })
})

describe('getGa4Identity — gate de consentimiento', () => {
  it('sin consentimiento de analítica: resuelve null sin leer cookies ni llamar a gtag', async () => {
    hasAnalyticsConsentMock.mockReturnValue(false)
    const gtag = vi.fn()
    stubBrowser({ gtag, cookie: '_ga=GA1.2.123456789.1700000000; _ga_31S000HRP4=GS1.1.1700000500.3.1.1700000600.0.0.0' })

    const result = await getGa4Identity()

    expect(result).toEqual({ clientId: null, sessionId: null })
    expect(gtag).not.toHaveBeenCalled()
  })

  it('con consentimiento vuelve a capturar normalmente', async () => {
    hasAnalyticsConsentMock.mockReturnValue(true)
    stubBrowser({ cookie: '_ga=GA1.2.123456789.1700000000; _ga_31S000HRP4=GS1.1.1700000500.3.1.1700000600.0.0.0' })

    const result = await getGa4Identity()

    expect(result.clientId).toBe('123456789.1700000000')
    expect(result.sessionId).toBe('1700000500')
  })
})

describe('parseClientIdFromGaCookie', () => {
  it('formato válido GA1.<depth>.<id1>.<id2>', () => {
    expect(parseClientIdFromGaCookie('GA1.2.111.222')).toBe('111.222')
  })

  it('null si no matchea el formato', () => {
    expect(parseClientIdFromGaCookie('cualquier-cosa')).toBeNull()
    expect(parseClientIdFromGaCookie(null)).toBeNull()
  })
})

describe('parseSessionIdFromGaSessionCookie', () => {
  it('formato GS1 (dot-separated): 3er segmento numérico', () => {
    expect(parseSessionIdFromGaSessionCookie('GS1.1.1700000000.4.1.1700000100.0.0.0')).toBe('1700000000')
  })

  it('formato GS2 (key=valor con $): toma el token s<digitos>', () => {
    expect(parseSessionIdFromGaSessionCookie('GS2.1.s1700000000$o4$g1$t1700000100')).toBe('1700000000')
  })

  it('GS1 con 3er segmento no numérico: null (no se adivina)', () => {
    expect(parseSessionIdFromGaSessionCookie('GS1.1.no-es-un-numero.4.1')).toBeNull()
  })

  it('prefijo desconocido: null', () => {
    expect(parseSessionIdFromGaSessionCookie('GS3.algo.raro')).toBeNull()
  })

  it('null/vacío: null', () => {
    expect(parseSessionIdFromGaSessionCookie(null)).toBeNull()
    expect(parseSessionIdFromGaSessionCookie('')).toBeNull()
  })
})
