import { createHash } from 'crypto'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { buildIntegritySignature, buildWompiCheckoutUrl, verifyWompiEventChecksum, type WompiEventPayload } from './wompi_client'

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('buildIntegritySignature', () => {
  // Fórmula documentada en docs.wompi.co/docs/colombia/widget-checkout-web:
  // SHA256("<Reference><AmountInCents><Currency><Secret>"). Se reproduce el
  // hash de forma independiente acá (sin depender de un valor fijo tomado
  // de la documentación, que no publica el resultado del hash) para
  // verificar que la implementación sigue exactamente esa fórmula.
  it('coincide con SHA256(reference + amountInCents + currency + secret)', () => {
    vi.stubEnv('WOMPI_INTEGRITY_SECRET', 'test_integrity_secret')

    const reference = 'PAY-abc123'
    const amountInCents = 9500000
    const currency = 'COP'

    const expected = createHash('sha256').update(`${reference}${amountInCents}${currency}test_integrity_secret`).digest('hex')

    expect(buildIntegritySignature(reference, amountInCents, currency)).toBe(expected)
  })

  it('cambia si cambia el monto (protege contra manipular el total desde el navegador)', () => {
    vi.stubEnv('WOMPI_INTEGRITY_SECRET', 'test_integrity_secret')

    const a = buildIntegritySignature('PAY-abc123', 9500000, 'COP')
    const b = buildIntegritySignature('PAY-abc123', 1, 'COP')

    expect(a).not.toBe(b)
  })

  it('lanza si falta WOMPI_INTEGRITY_SECRET', () => {
    vi.stubEnv('WOMPI_INTEGRITY_SECRET', '')
    expect(() => buildIntegritySignature('PAY-abc123', 9500000, 'COP')).toThrow()
  })
})

describe('buildWompiCheckoutUrl', () => {
  it('arma la URL de Web Checkout con los parámetros oficiales, sin exponer el secreto de integridad', () => {
    vi.stubEnv('NEXT_PUBLIC_WOMPI_PUBLIC_KEY', 'pub_test_abc')
    vi.stubEnv('WOMPI_INTEGRITY_SECRET', 'test_integrity_secret')

    const url = buildWompiCheckoutUrl({
      reference: 'PAY-abc123',
      amountInCents: 9500000,
      currency: 'COP',
      redirectUrl: 'https://madcarmo.example/carrito/retorno?ref=PAY-abc123',
    })

    const parsed = new URL(url)
    expect(parsed.origin + parsed.pathname).toBe('https://checkout.wompi.co/p/')
    expect(parsed.searchParams.get('public-key')).toBe('pub_test_abc')
    expect(parsed.searchParams.get('reference')).toBe('PAY-abc123')
    expect(parsed.searchParams.get('amount-in-cents')).toBe('9500000')
    expect(parsed.searchParams.get('currency')).toBe('COP')
    expect(parsed.searchParams.get('redirect-url')).toBe('https://madcarmo.example/carrito/retorno?ref=PAY-abc123')
    expect(parsed.searchParams.get('signature:integrity')).toMatch(/^[a-f0-9]{64}$/)
    expect(url).not.toContain('test_integrity_secret')
  })
})

describe('verifyWompiEventChecksum', () => {
  // Algoritmo documentado en docs.wompi.co/docs/colombia/eventos: resolver
  // cada ruta de signature.properties dentro de `data`, concatenar los
  // valores en orden, agregar el timestamp y el secreto de eventos, y
  // hashear con SHA256.
  function signedPayload(overrides?: Partial<WompiEventPayload>): WompiEventPayload {
    const timestamp = 1530291411
    const data = { transaction: { id: '1234-1610641025-49201', status: 'APPROVED', amount_in_cents: 4490000 } }
    const properties = ['transaction.id', 'transaction.status', 'transaction.amount_in_cents']
    const concatenated = properties.map((p) => String(p.split('.').reduce<unknown>((v, k) => (v as Record<string, unknown>)[k], data))).join('')
    const checksum = createHash('sha256').update(`${concatenated}${timestamp}test_events_secret`).digest('hex')

    return {
      event: 'transaction.updated',
      data,
      environment: 'test',
      signature: { properties, checksum },
      timestamp,
      sent_at: new Date(timestamp * 1000).toISOString(),
      ...overrides,
    }
  }

  it('acepta un evento con checksum válido', () => {
    vi.stubEnv('WOMPI_EVENTS_SECRET', 'test_events_secret')
    expect(verifyWompiEventChecksum(signedPayload())).toBe(true)
  })

  it('rechaza un evento con checksum manipulado', () => {
    vi.stubEnv('WOMPI_EVENTS_SECRET', 'test_events_secret')
    const payload = signedPayload()
    payload.signature.checksum = 'f'.repeat(64)
    expect(verifyWompiEventChecksum(payload)).toBe(false)
  })

  it('rechaza si el payload fue alterado después de firmarse (ej. status cambiado)', () => {
    vi.stubEnv('WOMPI_EVENTS_SECRET', 'test_events_secret')
    const payload = signedPayload()
    payload.data.transaction.status = 'DECLINED'
    expect(verifyWompiEventChecksum(payload)).toBe(false)
  })

  it('rechaza si falta la sección signature', () => {
    vi.stubEnv('WOMPI_EVENTS_SECRET', 'test_events_secret')
    const payload = signedPayload({ signature: { properties: [], checksum: '' } })
    expect(verifyWompiEventChecksum(payload)).toBe(false)
  })
})
