import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WompiCheckoutPayload } from '@/types/database'

// checkout_recovery_service: creación/consumo del token del botón
// "FINALIZAR PEDIDO" + reconstrucción del carrito desde el snapshot
// preciado. Se mockea el cliente service_role (createAdminClient). No toca
// MailerLite ni Wompi.

const { adminMock } = vi.hoisted(() => ({ adminMock: { rpc: vi.fn(), from: vi.fn() } }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => adminMock }))

// from(table) devuelve un builder encadenable; el resultado terminal se
// define por test con setFromResult(table, result).
const fromResults = new Map<string, { data: unknown; error: unknown }>()
function setFromResult(table: string, data: unknown, error: unknown = null) {
  fromResults.set(table, { data, error })
}
function makeBuilder(table: string) {
  const result = fromResults.get(table) ?? { data: null, error: null }
  const builder: Record<string, unknown> = {}
  const chain = () => builder
  for (const m of ['select', 'insert', 'update', 'upsert', 'eq', 'lt', 'in', 'not']) builder[m] = vi.fn(chain)
  builder.single = vi.fn(async () => result)
  builder.maybeSingle = vi.fn(async () => result)
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return builder
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  fromResults.clear()
  process.env.NEXT_PUBLIC_SITE_URL = 'https://madcarmo.com'
  adminMock.from.mockImplementation((table: string) => makeBuilder(table))
  adminMock.rpc.mockReturnValue({ single: vi.fn(async () => ({ data: null, error: null })) })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('hashRecoveryToken', () => {
  it('sha256 hex determinista, nunca devuelve el token en claro', async () => {
    const { hashRecoveryToken } = await import('./checkout_recovery_service')
    const h = hashRecoveryToken('abc123')
    expect(h).toMatch(/^[0-9a-f]{64}$/)
    expect(h).toBe(hashRecoveryToken('abc123'))
    expect(h).not.toContain('abc123')
  })
})

describe('createRecoveryToken', () => {
  it('inserta el HASH (no el token) y devuelve el token en claro + tokenId', async () => {
    setFromResult('checkout_recovery_tokens', { id: 'tok-row-1' })
    const { createRecoveryToken, hashRecoveryToken } = await import('./checkout_recovery_service')

    const { token, tokenId } = await createRecoveryToken('pa-1', 72)

    expect(tokenId).toBe('tok-row-1')
    expect(token).toBeTruthy()
    const insertCall = adminMock.from.mock.results.find((r) => r.value)?.value
    // la fila insertada lleva token_hash = sha256(token), nunca el token
    const inserted = (insertCall.insert as ReturnType<typeof vi.fn>).mock.calls[0][0]
    expect(inserted.token_hash).toBe(hashRecoveryToken(token))
    expect(inserted.token_hash).not.toBe(token)
    expect(inserted.payment_attempt_id).toBe('pa-1')
    expect(new Date(inserted.expires_at).getTime()).toBeGreaterThan(Date.now())
  })
})

describe('consumeRecoveryToken', () => {
  function mockRpc(row: unknown, error: unknown = null) {
    adminMock.rpc.mockReturnValue({ single: vi.fn(async () => ({ data: row, error })) })
  }

  it('token válido -> status valid + payload', async () => {
    const payload = { customer_email: 'a@b.com', items: [] }
    mockRpc({ status: 'valid', payment_attempt_id: 'pa-9', checkout_payload: payload })
    const { consumeRecoveryToken } = await import('./checkout_recovery_service')

    const res = await consumeRecoveryToken('raw-token')
    expect(res).toEqual({ status: 'valid', paymentAttemptId: 'pa-9', payload })
    // se llamó a la RPC con el HASH, no con el token en claro
    const args = adminMock.rpc.mock.calls[0]
    expect(args[0]).toBe('consume_checkout_recovery_token')
    expect(args[1].p_token_hash).not.toBe('raw-token')
    expect(args[1].p_token_hash).toMatch(/^[0-9a-f]{64}$/)
  })

  it('token inexistente -> invalid', async () => {
    mockRpc({ status: 'invalid', payment_attempt_id: null, checkout_payload: null })
    const { consumeRecoveryToken } = await import('./checkout_recovery_service')
    expect(await consumeRecoveryToken('x')).toEqual({ status: 'invalid' })
  })

  it('token expirado -> expired', async () => {
    mockRpc({ status: 'expired', payment_attempt_id: null, checkout_payload: null })
    const { consumeRecoveryToken } = await import('./checkout_recovery_service')
    expect(await consumeRecoveryToken('x')).toEqual({ status: 'expired' })
  })

  it('token revocado -> revoked', async () => {
    mockRpc({ status: 'revoked', payment_attempt_id: null, checkout_payload: null })
    const { consumeRecoveryToken } = await import('./checkout_recovery_service')
    expect(await consumeRecoveryToken('x')).toEqual({ status: 'revoked' })
  })
})

function payloadWith(items: WompiCheckoutPayload['items']): WompiCheckoutPayload {
  return {
    recipient_name: 'R', recipient_document_type: null, recipient_document_number: null,
    shipping_department: 'Antioquia', shipping_city: 'Medellín', shipping_address: 'Calle 1',
    shipping_neighborhood: 'Centro', shipping_complement: null, shipping_notes: null, shipping_phone: '3000000000',
    customer_name: 'Juan Pérez', customer_email: 'juan@example.com', customer_document: '123', customer_phone: '3115555555',
    subtotal: 100000, discount: 0, newsletter_discount: 0, newsletter_discount_percentage: null,
    discount_code_id: null, discount_code: null, discount_code_percentage: null, discount_code_amount: 10000,
    shipping_cost: 12000, total: 102000, items,
  }
}

function item(over: Partial<WompiCheckoutPayload['items'][number]> = {}): WompiCheckoutPayload['items'][number] {
  return {
    variant_id: 'v1', product_id: 'p1', product_type: 'tshirt', quantity: 1, unit_price: 59900,
    product_name: 'Camiseta X', color: 'Negro', size: 'M' as never, image_url: 'https://cdn/x.webp',
    product_reference: 'MDC-0001', ...over,
  }
}

describe('buildRecoveredCart', () => {
  it('mapea el snapshot a CartItem[] y arrastra los totales del momento del abandono', async () => {
    setFromResult('tshirt', [{ id: 'p1', slug: 'camiseta-x' }])
    const { buildRecoveredCart } = await import('./checkout_recovery_service')

    const res = await buildRecoveredCart(payloadWith([item({ quantity: 3 })]))

    expect(res.removedNames).toEqual([])
    expect(res.items).toHaveLength(1)
    expect(res.items[0]).toMatchObject({
      productType: 'tshirt', productId: 'p1', variantId: 'v1', slug: 'camiseta-x',
      name: 'Camiseta X', reference: 'MDC-0001', color: 'Negro', size: 'M',
      price: 59900, originalPrice: 59900, quantity: 3, freeShipping: false,
    })
    expect(res.totals).toEqual({ subtotal: 100000, discount: 10000, shippingCost: 12000, total: 102000 })
  })

  it('producto eliminado (no aparece en su tabla) -> se descarta y se reporta en removedNames', async () => {
    setFromResult('tshirt', [{ id: 'p1', slug: 'camiseta-x' }]) // p2 no existe
    const { buildRecoveredCart } = await import('./checkout_recovery_service')

    const res = await buildRecoveredCart(
      payloadWith([item(), item({ product_id: 'p2', product_name: 'Camiseta Fantasma' })])
    )

    expect(res.items.map((i) => i.productId)).toEqual(['p1'])
    expect(res.removedNames).toEqual(['Camiseta Fantasma'])
  })

  it('varios tipos de producto: una consulta por tabla, mezcla resultados', async () => {
    setFromResult('tshirt', [{ id: 'p1', slug: 'camiseta-x' }])
    setFromResult('cap', [{ id: 'c1', slug: 'gorra-y' }])
    setFromResult('combo', [])
    const { buildRecoveredCart } = await import('./checkout_recovery_service')

    const res = await buildRecoveredCart(
      payloadWith([
        item(),
        item({ product_id: 'c1', product_type: 'cap', product_name: 'Gorra Y' }),
        item({ product_id: 'k1', product_type: 'combo', product_name: 'Combo Z' }),
      ])
    )

    expect(res.items.map((i) => i.slug)).toEqual(['camiseta-x', 'gorra-y'])
    expect(res.removedNames).toEqual(['Combo Z'])
  })
})
