import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// Cliente de bajo nivel de la MailerLite E-commerce API. Se mockea `fetch`
// global (límite real de red). Se verifica: endpoint/método/headers exactos
// (verificados contra developers.mailerlite.com), que el order va con
// status:'pending' (lo que dispara la automatización "Carrito abandonado"),
// que el checkout_url del carrito se fija con un PUT aparte, que los precios
// COP van como número decimal y NUNCA en centavos, y que el API key jamás
// aparece en un mensaje de error.
const ORIGINAL_ENV = { ...process.env }

beforeEach(() => {
  vi.resetModules()
  process.env = { ...ORIGINAL_ENV, MAILERLITE_API_KEY: 'sk_test_secreto_abc', MAILERLITE_ECOMMERCE_SHOP_ID: '98157' }
})

afterEach(() => {
  vi.unstubAllGlobals()
  process.env = { ...ORIGINAL_ENV }
})

function okJson(body: unknown, status = 200) {
  return { ok: true, status, text: async () => JSON.stringify(body) }
}

describe('createEcommerceProduct', () => {
  it('POST /ecommerce/shops/98157/products con Bearer y devuelve data.id', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okJson({ data: { id: 'ml-prod-1' } }, 201))
    vi.stubGlobal('fetch', fetchMock)

    const { createEcommerceProduct } = await import('./ecommerce_client')
    const id = await createEcommerceProduct({
      name: 'Camiseta X',
      price: 59900,
      url: 'https://madcarmo.com/producto/camiseta-x',
      image: 'https://cdn.supabase.co/storage/v1/object/public/images/x.webp',
    })

    expect(id).toBe('ml-prod-1')
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://connect.mailerlite.com/api/ecommerce/shops/98157/products')
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer sk_test_secreto_abc')
    const body = JSON.parse(init.body as string)
    expect(body).toMatchObject({ name: 'Camiseta X', price: 59900, url: expect.stringContaining('/producto/camiseta-x') })
    // COP: número decimal tal cual, NUNCA * 100
    expect(body.price).toBe(59900)
  })
})

describe('createPendingEcommerceOrder', () => {
  it('POST orders con status:"pending", customer.email, items y total_price; devuelve orderId + cartId', async () => {
    const fetchMock = vi.fn().mockResolvedValue(
      okJson({ data: { id: 'ml-order-1', cart: { id: 'ml-cart-1' } } }, 201)
    )
    vi.stubGlobal('fetch', fetchMock)

    const { createPendingEcommerceOrder } = await import('./ecommerce_client')
    const res = await createPendingEcommerceOrder({
      email: 'juan@example.com',
      items: [
        { ecommerce_product_id: 'ml-prod-1', variant: 'Negro · M', quantity: 2, price: 59900 },
        { ecommerce_product_id: 'ml-prod-2', variant: 'Blanco · L', quantity: 1, price: 45000 },
      ],
      totalPrice: 164800,
      stage: 'checkout',
    })

    expect(res).toEqual({ orderId: 'ml-order-1', cartId: 'ml-cart-1' })
    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://connect.mailerlite.com/api/ecommerce/shops/98157/orders')
    const body = JSON.parse(init.body as string)
    expect(body.status).toBe('pending')
    // `stage` es el discriminador entre abandoned_cart y abandoned_checkout.
    expect(body.stage).toBe('checkout')
    expect(body.customer).toEqual({ email: 'juan@example.com', create_subscriber: true, accepts_marketing: false })
    expect(body.total_price).toBe(164800)
    expect(body.cart.items).toEqual([
      { ecommerce_product_id: 'ml-prod-1', variant: 'Negro · M', quantity: 2, price: 59900 },
      { ecommerce_product_id: 'ml-prod-2', variant: 'Blanco · L', quantity: 1, price: 45000 },
    ])
  })

  it('cartId null si la respuesta no trae data.cart.id', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(okJson({ data: { id: 'ml-order-2' } }, 201)))
    const { createPendingEcommerceOrder } = await import('./ecommerce_client')
    const res = await createPendingEcommerceOrder({ email: 'a@b.com', items: [], totalPrice: 0, stage: 'cart' })
    expect(res).toEqual({ orderId: 'ml-order-2', cartId: null })
  })
})

describe('setEcommerceCartCheckoutUrl', () => {
  it('PUT /ecommerce/shops/98157/carts/:id con checkout_url y cart_total', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '' })
    vi.stubGlobal('fetch', fetchMock)

    const { setEcommerceCartCheckoutUrl } = await import('./ecommerce_client')
    await setEcommerceCartCheckoutUrl('ml-cart-1', 'https://madcarmo.com/carrito/recuperar/tok123', 164800)

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://connect.mailerlite.com/api/ecommerce/shops/98157/carts/ml-cart-1')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({
      checkout_url: 'https://madcarmo.com/carrito/recuperar/tok123',
      cart_total: 164800,
    })
  })
})

describe('completeEcommerceOrder', () => {
  it('PUT /ecommerce/shops/98157/orders/:id con status:"complete"', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ ok: true, status: 200, text: async () => '' })
    vi.stubGlobal('fetch', fetchMock)

    const { completeEcommerceOrder } = await import('./ecommerce_client')
    await completeEcommerceOrder('ml-order-9')

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://connect.mailerlite.com/api/ecommerce/shops/98157/orders/ml-order-9')
    expect(init.method).toBe('PUT')
    expect(JSON.parse(init.body as string)).toEqual({ status: 'complete' })
  })
})

describe('upsertEcommerceSubscriber', () => {
  it('POST /subscribers con fields.name y fields.phone (alimenta {$name}); nunca agrega grupos', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okJson({ data: { id: 'sub-1' } }, 200))
    vi.stubGlobal('fetch', fetchMock)

    const { upsertEcommerceSubscriber } = await import('./ecommerce_client')
    await upsertEcommerceSubscriber('juan@example.com', { name: '  Juan Pérez ', phone: '  3115555555 ' })

    const [url, init] = fetchMock.mock.calls[0]
    expect(url).toBe('https://connect.mailerlite.com/api/subscribers')
    const body = JSON.parse(init.body as string)
    expect(body).toEqual({ email: 'juan@example.com', fields: { name: 'Juan Pérez', phone: '3115555555' } })
    expect(body).not.toHaveProperty('groups')
  })

  it('sin nombre ni teléfono -> no llama a la API (el order igual crea el suscriptor)', async () => {
    const fetchMock = vi.fn()
    vi.stubGlobal('fetch', fetchMock)

    const { upsertEcommerceSubscriber } = await import('./ecommerce_client')
    await upsertEcommerceSubscriber('juan@example.com', { name: null, phone: '   ' })

    expect(fetchMock).not.toHaveBeenCalled()
  })

  it('solo teléfono -> fields solo con phone', async () => {
    const fetchMock = vi.fn().mockResolvedValue(okJson({ data: {} }))
    vi.stubGlobal('fetch', fetchMock)

    const { upsertEcommerceSubscriber } = await import('./ecommerce_client')
    await upsertEcommerceSubscriber('juan@example.com', { phone: '3115555555' })

    expect(JSON.parse(fetchMock.mock.calls[0][1].body as string).fields).toEqual({ phone: '3115555555' })
  })
})

describe('errores', () => {
  it('HTTP no-ok -> lanza con el status, sin el API key', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue({ ok: false, status: 422, text: async () => 'invalid' }))
    const { createEcommerceProduct } = await import('./ecommerce_client')
    await expect(
      createEcommerceProduct({ name: 'x', price: 1, url: 'u', image: 'i' })
    ).rejects.toThrow(/422/)
    await expect(
      createEcommerceProduct({ name: 'x', price: 1, url: 'u', image: 'i' })
    ).rejects.not.toThrow(/sk_test_secreto_abc/)
  })

  it('MAILERLITE_API_KEY faltante -> lanza sin exponer variables', async () => {
    delete process.env.MAILERLITE_API_KEY
    vi.stubGlobal('fetch', vi.fn())
    const { createEcommerceProduct } = await import('./ecommerce_client')
    await expect(createEcommerceProduct({ name: 'x', price: 1, url: 'u', image: 'i' })).rejects.toThrow(
      'Falta configurar MAILERLITE_API_KEY'
    )
  })
})
