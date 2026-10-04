import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { WompiCheckoutPayload } from '@/types/database'

// abandoned_cart_mailerlite_service: orquesta el envío de carritos
// abandonados a la MailerLite E-commerce API. La definición de "abandonado"
// y las exclusiones (compra completada / pago aprobado / stock_conflict /
// dentro de ventana / ya enviado) las decide la RPC
// list_abandoned_cart_attempts_for_mailerlite (verificada aparte en
// supabase/manual_verification/); acá se mockea esa RPC y se verifica que
// el servicio: 1) manda a MailerLite exactamente lo que la RPC devuelve,
// 2) arma el payload de e-commerce correcto para 1..N productos, cantidades
// y descuento, 3) es idempotente (no reenvía lo ya enviado), 4) genera el
// enlace de recuperación como checkout_url del carrito.

const { adminMock } = vi.hoisted(() => ({ adminMock: { rpc: vi.fn(), from: vi.fn() } }))
const ml = vi.hoisted(() => ({
  createEcommerceProduct: vi.fn(),
  createPendingEcommerceOrder: vi.fn(),
  setEcommerceCartCheckoutUrl: vi.fn(),
  upsertEcommerceSubscriber: vi.fn(),
}))
const recovery = vi.hoisted(() => ({ createRecoveryToken: vi.fn(), getProductSlugMap: vi.fn() }))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => adminMock }))
vi.mock('@/lib/mailerlite/ecommerce_client', () => ml)
vi.mock('@/lib/services/checkout_recovery_service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./checkout_recovery_service')>()
  return { ...actual, createRecoveryToken: recovery.createRecoveryToken, getProductSlugMap: recovery.getProductSlugMap }
})

// ---- fake del cliente service_role ----
const fromQueue = new Map<string, Array<{ data: unknown; error: unknown }>>()
function setQueue(table: string, results: Array<{ data: unknown; error?: unknown }>) {
  fromQueue.set(
    table,
    results.map((r) => ({ data: r.data, error: r.error ?? null }))
  )
}

// ---- fake de newsletter_subscribers (fuente de verdad de la elegibilidad) ----
// Evalúa de verdad los filtros eq/in que usa getConfirmedNewsletterEmailsAmong.
let newsletterRows: Array<{ email: string; status: 'pending' | 'confirmed' | 'unsubscribed' }> = []
let newsletterError: unknown = null
function makeNewsletterBuilder() {
  const filters: Array<(r: Record<string, unknown>) => boolean> = []
  const builder: Record<string, unknown> = {}
  builder.select = vi.fn(() => builder)
  builder.eq = vi.fn((col: string, val: unknown) => (filters.push((r) => r[col] === val), builder))
  builder.in = vi.fn((col: string, vals: unknown[]) => (filters.push((r) => vals.includes(r[col])), builder))
  builder.then = (resolve: (v: unknown) => unknown) =>
    Promise.resolve(
      newsletterError
        ? { data: null, error: newsletterError }
        : { data: newsletterRows.filter((r) => filters.every((f) => f(r))).map((r) => ({ email: r.email })), error: null }
    ).then(resolve)
  return builder
}
function makeBuilder(table: string) {
  if (table === 'newsletter_subscribers') return makeNewsletterBuilder()
  const result = fromQueue.get(table)?.shift() ?? { data: null, error: null }
  const builder: Record<string, unknown> = {}
  const chain = () => builder
  for (const m of ['select', 'insert', 'update', 'upsert', 'eq', 'lt', 'in', 'not']) builder[m] = vi.fn(chain)
  builder.single = vi.fn(async () => result)
  builder.maybeSingle = vi.fn(async () => result)
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return builder
}

function item(over: Partial<WompiCheckoutPayload['items'][number]> = {}): WompiCheckoutPayload['items'][number] {
  return {
    variant_id: 'v1', product_id: 'p1', product_type: 'tshirt', quantity: 1, unit_price: 59900,
    product_name: 'Camiseta X', color: 'Negro', size: 'M' as never, image_url: 'https://cdn/x.webp',
    product_reference: 'MDC-0001', ...over,
  }
}
function payload(over: Partial<WompiCheckoutPayload> = {}): WompiCheckoutPayload {
  return {
    recipient_name: 'R', recipient_document_type: null, recipient_document_number: null,
    shipping_department: 'Antioquia', shipping_city: 'Medellín', shipping_address: 'Calle 1',
    shipping_neighborhood: 'Centro', shipping_complement: null, shipping_notes: null, shipping_phone: '3000000000',
    customer_name: 'Juan Pérez', customer_email: 'JUAN@example.com', customer_document: '123', customer_phone: '3115555555',
    subtotal: 100000, discount: 0, newsletter_discount: 0, newsletter_discount_percentage: null,
    discount_code_id: null, discount_code: null, discount_code_percentage: null, discount_code_amount: 0,
    shipping_cost: 0, total: 59900, items: [item()], ...over,
  }
}
function rpcRows(rows: Array<{ payment_attempt_id: string; checkout_payload: WompiCheckoutPayload; updated_at?: string }>) {
  adminMock.rpc.mockResolvedValue({
    data: rows.map((r) => ({ updated_at: '2026-08-01T00:00:00Z', ...r })),
    error: null,
  })
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  fromQueue.clear()
  // Por defecto los emails de los tests existentes son suscriptores activos.
  newsletterRows = [
    { email: 'juan@example.com', status: 'confirmed' },
    { email: 'guest@x.com', status: 'confirmed' },
    { email: 'auth@x.com', status: 'confirmed' },
    { email: 'bad@x.com', status: 'confirmed' },
    { email: 'ok@x.com', status: 'confirmed' },
  ]
  newsletterError = null
  process.env.NEXT_PUBLIC_SITE_URL = 'https://madcarmo.com'
  adminMock.from.mockImplementation((t: string) => makeBuilder(t))
  adminMock.rpc.mockResolvedValue({ data: [], error: null })
  ml.createEcommerceProduct.mockImplementation(async () => `ml-prod-${Math.random().toString(36).slice(2, 7)}`)
  ml.createPendingEcommerceOrder.mockResolvedValue({ orderId: 'ml-order-1', cartId: 'ml-cart-1' })
  ml.setEcommerceCartCheckoutUrl.mockResolvedValue(undefined)
  ml.upsertEcommerceSubscriber.mockResolvedValue(undefined)
  recovery.createRecoveryToken.mockResolvedValue({ token: 'raw-tok-123', tokenId: 'tok-row-1' })
  recovery.getProductSlugMap.mockResolvedValue(
    new Map([
      ['tshirt:p1', 'camiseta-x'],
      ['tshirt:p2', 'camiseta-y'],
      ['tshirt:p3', 'camiseta-z'],
      ['cap:c1', 'gorra-1'],
    ])
  )
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function run() {
  const { processAbandonedCarts } = await import('./abandoned_cart_mailerlite_service')
  return processAbandonedCarts()
}

describe('processAbandonedCarts — envío', () => {
  it('carrito abandonado (la RPC lo devuelve) -> crea order pending y marca sent_at', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    const res = await run()

    expect(res).toEqual({ processed: 1, sent: 1, skipped: 0, failed: 0 })
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(1)
    const orderArg = ml.createPendingEcommerceOrder.mock.calls[0][0]
    expect(orderArg.email).toBe('juan@example.com') // normalizado a minúsculas
    expect(orderArg.totalPrice).toBe(59900)
    expect(orderArg.stage).toBe('checkout') // -> automatización "Pago Abandonado"
    // se marcó como enviado
    const updates = adminMock.from.mock.calls.filter((c) => c[0] === 'mailerlite_abandoned_cart_events')
    expect(updates.length).toBeGreaterThanOrEqual(2)
  })

  it('la RPC no devuelve nada (carrito reciente / comprado / aprobado / stock_conflict) -> no se envía nada', async () => {
    rpcRows([])
    const res = await run()
    expect(res).toEqual({ processed: 0, sent: 0, skipped: 0, failed: 0 })
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })

  it('carrito con 1 producto -> 1 línea', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload({ items: [item({ quantity: 2 })], total: 119800 }) }])
    await run()
    const { items } = ml.createPendingEcommerceOrder.mock.calls[0][0]
    expect(items).toEqual([
      { ecommerce_product_id: expect.any(String), variant: 'Negro · M', quantity: 2, price: 59900 },
    ])
  })

  it('carrito con 3 productos -> 3 líneas, sin hardcodear product1/2/3', async () => {
    rpcRows([
      {
        payment_attempt_id: 'pa-1',
        checkout_payload: payload({
          items: [
            item({ product_id: 'p1', product_name: 'A', size: 'M' as never }),
            item({ product_id: 'p2', variant_id: 'v2', product_name: 'B', color: 'Blanco', size: 'L' as never }),
            item({ product_id: 'p3', variant_id: 'v3', product_name: 'C', color: 'Rojo', size: 'S' as never }),
          ],
          total: 179700,
        }),
      },
    ])
    await run()
    const { items } = ml.createPendingEcommerceOrder.mock.calls[0][0]
    expect(items).toHaveLength(3)
    expect(items.map((i: { variant: string }) => i.variant)).toEqual(['Negro · M', 'Blanco · L', 'Rojo · S'])
  })

  it('carrito con más de 3 productos (5) -> 5 líneas', async () => {
    const items = Array.from({ length: 5 }, (_, i) =>
      item({ product_id: `p${i + 1}`, variant_id: `v${i + 1}`, product_name: `P${i + 1}` })
    )
    recovery.getProductSlugMap.mockResolvedValue(
      new Map(items.map((it) => [`tshirt:${it.product_id}`, `slug-${it.product_id}`]))
    )
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload({ items, total: 299500 }) }])
    await run()
    expect(ml.createPendingEcommerceOrder.mock.calls[0][0].items).toHaveLength(5)
  })

  it('cantidades múltiples y descuento -> quantity y total_price del snapshot, sin recalcular', async () => {
    rpcRows([
      {
        payment_attempt_id: 'pa-1',
        checkout_payload: payload({
          items: [item({ quantity: 3 }), item({ product_id: 'p2', variant_id: 'v2', quantity: 5, unit_price: 45000 })],
          discount_code_amount: 20000,
          total: 384700,
        }),
      },
    ])
    await run()
    const arg = ml.createPendingEcommerceOrder.mock.calls[0][0]
    expect(arg.items.map((i: { quantity: number }) => i.quantity)).toEqual([3, 5])
    expect(arg.totalPrice).toBe(384700)
  })

  it('sin teléfono -> upsertEcommerceSubscriber recibe phone vacío/undefined y no rompe', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload({ customer_phone: '' }) }])
    await run()
    expect(ml.upsertEcommerceSubscriber).toHaveBeenCalledWith('juan@example.com', {
      name: 'Juan Pérez',
      phone: '',
    })
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(1)
  })

  it('usuario autenticado o invitado: mismo camino (identidad = email del snapshot)', async () => {
    rpcRows([
      { payment_attempt_id: 'pa-guest', checkout_payload: payload({ customer_email: 'guest@x.com' }) },
      { payment_attempt_id: 'pa-auth', checkout_payload: payload({ customer_email: 'auth@x.com' }) },
    ])
    const res = await run()
    expect(res.sent).toBe(2)
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(2)
  })

  it('el order SIEMPRE va con status implícito pending vía createPendingEcommerceOrder + checkout_url = enlace de recuperación', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    await run()
    expect(recovery.createRecoveryToken).toHaveBeenCalledWith('pa-1')
    expect(ml.setEcommerceCartCheckoutUrl).toHaveBeenCalledWith(
      'ml-cart-1',
      'https://madcarmo.com/carrito/recuperar/raw-tok-123',
      59900
    )
  })

  it('reutiliza el ecommerce_product_id ya mapeado en vez de recrearlo', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    // 1ª lectura de mailerlite_abandoned_cart_events: sin evento previo.
    // Luego, lectura de mailerlite_ecommerce_products: ya existe el mapeo.
    setQueue('mailerlite_abandoned_cart_events', [{ data: null }])
    setQueue('mailerlite_ecommerce_products', [{ data: { mailerlite_product_id: 'ml-prod-existente' } }])
    await run()
    expect(ml.createEcommerceProduct).not.toHaveBeenCalled()
    expect(ml.createPendingEcommerceOrder.mock.calls[0][0].items[0].ecommerce_product_id).toBe('ml-prod-existente')
  })
})

describe('processAbandonedCarts — idempotencia', () => {
  it('evento ya con sent_at -> skipped, no reenvía (defensa ante carrera; la RPC ya lo excluye)', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    setQueue('mailerlite_abandoned_cart_events', [{ data: { sent_at: '2026-08-02T00:00:00Z', attempts: 1 } }])
    const res = await run()
    expect(res).toEqual({ processed: 1, sent: 0, skipped: 1, failed: 0 })
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })

  it('reintentos agotados (attempts >= 5) -> skipped', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    setQueue('mailerlite_abandoned_cart_events', [{ data: { sent_at: null, attempts: 5 } }])
    const res = await run()
    expect(res.skipped).toBe(1)
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })

  it('correr el barrido dos veces sobre el mismo carrito -> el 2º ciclo no reencola (la RPC ya no lo devuelve)', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    await run()
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(1)

    vi.clearAllMocks()
    adminMock.from.mockImplementation((t: string) => makeBuilder(t))
    adminMock.rpc.mockResolvedValue({ data: [], error: null }) // la RPC ya lo excluye por sent_at
    const res2 = await run()
    expect(res2).toEqual({ processed: 0, sent: 0, skipped: 0, failed: 0 })
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })
})

describe('processAbandonedCarts — robustez', () => {
  it('snapshot sin email -> no puede ser suscriptor: skipped, no llama a MailerLite', async () => {
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload({ customer_email: '   ' }) }])
    const res = await run()
    expect(res).toEqual({ processed: 1, sent: 0, skipped: 1, failed: 0 })
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
    expect(ml.upsertEcommerceSubscriber).not.toHaveBeenCalled()
  })

  it('un fallo de MailerLite en un carrito no frena los demás', async () => {
    rpcRows([
      { payment_attempt_id: 'pa-bad', checkout_payload: payload({ customer_email: 'bad@x.com' }) },
      { payment_attempt_id: 'pa-ok', checkout_payload: payload({ customer_email: 'ok@x.com' }) },
    ])
    ml.createPendingEcommerceOrder
      .mockRejectedValueOnce(new Error('MailerLite 500'))
      .mockResolvedValueOnce({ orderId: 'ml-order-2', cartId: 'ml-cart-2' })
    const res = await run()
    expect(res).toMatchObject({ processed: 2, sent: 1, failed: 1 })
  })

  it('producto eliminado -> igual se envía a MailerLite con URL de tienda como fallback (no rompe el envío)', async () => {
    recovery.getProductSlugMap.mockResolvedValue(new Map()) // ningún slug: producto ya no existe
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    const res = await run()
    expect(res.sent).toBe(1)
    expect(ml.createEcommerceProduct).toHaveBeenCalledWith(
      expect.objectContaining({ url: 'https://madcarmo.com' })
    )
  })
})

// Regla: SOLO suscriptores ACTIVOS (status='confirmed') del Newsletter de
// Madcarmo reciben "Pago Abandonado". La fuente de verdad es
// newsletter_subscribers por email — nunca MailerLite ni profile_id.
describe('processAbandonedCarts — elegibilidad por Newsletter', () => {
  function expectNothingSentToMailerLite() {
    expect(ml.upsertEcommerceSubscriber).not.toHaveBeenCalled()
    expect(ml.createEcommerceProduct).not.toHaveBeenCalled()
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
    expect(ml.setEcommerceCartCheckoutUrl).not.toHaveBeenCalled()
    expect(recovery.createRecoveryToken).not.toHaveBeenCalled()
    // ni siquiera se registra un intento en la tabla de eventos
    expect(adminMock.from.mock.calls.some((c) => c[0] === 'mailerlite_abandoned_cart_events')).toBe(false)
  }

  it('A: newsletter activo + pago abandonado -> MailerLite llamado', async () => {
    newsletterRows = [{ email: 'juan@example.com', status: 'confirmed' }]
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    const res = await run()
    expect(res).toEqual({ processed: 1, sent: 1, skipped: 0, failed: 0 })
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(1)
  })

  it('B: newsletter inactivo (unsubscribed / pending / sin fila) + pago abandonado -> MailerLite NO llamado', async () => {
    newsletterRows = [
      { email: 'baja@x.com', status: 'unsubscribed' },
      { email: 'pendiente@x.com', status: 'pending' },
    ]
    rpcRows([
      { payment_attempt_id: 'pa-1', checkout_payload: payload({ customer_email: 'baja@x.com' }) },
      { payment_attempt_id: 'pa-2', checkout_payload: payload({ customer_email: 'pendiente@x.com' }) },
      { payment_attempt_id: 'pa-3', checkout_payload: payload({ customer_email: 'nunca@x.com' }) },
    ])
    const res = await run()
    expect(res).toEqual({ processed: 3, sent: 0, skipped: 3, failed: 0 })
    expectNothingSentToMailerLite()
  })

  it('E: subscriber ya existente en MailerLite pero NO en el Newsletter de Madcarmo -> NO enviar', async () => {
    // El servicio no consulta MailerLite para decidir: aunque el email exista
    // allá como subscriber active, sin fila confirmed local no se envía.
    newsletterRows = []
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload({ customer_email: 'ya-en-mailerlite@x.com' }) }])
    const res = await run()
    expect(res.sent).toBe(0)
    expectNothingSentToMailerLite()
  })

  it('F: newsletter activo + subscriber inexistente en MailerLite -> sigue siendo elegible (el flujo lo crea)', async () => {
    newsletterRows = [{ email: 'nuevo@x.com', status: 'confirmed' }]
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload({ customer_email: 'nuevo@x.com' }) }])
    const res = await run()
    expect(res.sent).toBe(1)
    expect(ml.upsertEcommerceSubscriber).toHaveBeenCalledWith('nuevo@x.com', expect.anything())
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledWith(expect.objectContaining({ email: 'nuevo@x.com' }))
  })

  it('G: activo -> abandono enviado; se da de baja -> el siguiente NO se envía; se re-suscribe -> vuelve a ser elegible', async () => {
    newsletterRows = [{ email: 'juan@example.com', status: 'confirmed' }]
    rpcRows([{ payment_attempt_id: 'pa-dia1', checkout_payload: payload() }])
    expect((await run()).sent).toBe(1)

    vi.clearAllMocks()
    adminMock.from.mockImplementation((t: string) => makeBuilder(t))
    ml.createPendingEcommerceOrder.mockResolvedValue({ orderId: 'ml-order-2', cartId: 'ml-cart-2' })
    recovery.createRecoveryToken.mockResolvedValue({ token: 'raw-tok-2', tokenId: 'tok-row-2' })
    recovery.getProductSlugMap.mockResolvedValue(new Map())
    newsletterRows = [{ email: 'juan@example.com', status: 'unsubscribed' }]
    rpcRows([{ payment_attempt_id: 'pa-dia2', checkout_payload: payload() }])
    const res2 = await run()
    expect(res2).toEqual({ processed: 1, sent: 0, skipped: 1, failed: 0 })
    expectNothingSentToMailerLite()

    newsletterRows = [{ email: 'juan@example.com', status: 'confirmed' }]
    rpcRows([{ payment_attempt_id: 'pa-dia3', checkout_payload: payload() }])
    expect((await run()).sent).toBe(1)
  })

  it('H: invitado (profile_id NULL) con email X suscrito confirmed -> elegible (match por email, case-insensitive)', async () => {
    // El snapshot de un invitado no tiene profile_id: la identidad es el email.
    newsletterRows = [{ email: 'invitado@x.com', status: 'confirmed' }]
    rpcRows([{ payment_attempt_id: 'pa-guest', checkout_payload: payload({ customer_email: '  Invitado@X.com ' }) }])
    const res = await run()
    expect(res.sent).toBe(1)
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledWith(expect.objectContaining({ email: 'invitado@x.com' }))
  })

  it('I: invitado (profile_id NULL) con email X SIN fila en newsletter_subscribers -> no elegible, no se crea suscripción', async () => {
    newsletterRows = []
    rpcRows([{ payment_attempt_id: 'pa-guest', checkout_payload: payload({ customer_email: 'invitado@x.com' }) }])
    const res = await run()
    expect(res).toEqual({ processed: 1, sent: 0, skipped: 1, failed: 0 })
    expectNothingSentToMailerLite()
    expect(newsletterRows).toEqual([]) // el flujo de abandono nunca suscribe
  })

  it('lote mixto -> solo los suscritos llegan a MailerLite', async () => {
    newsletterRows = [{ email: 'si@x.com', status: 'confirmed' }]
    rpcRows([
      { payment_attempt_id: 'pa-no', checkout_payload: payload({ customer_email: 'no@x.com' }) },
      { payment_attempt_id: 'pa-si', checkout_payload: payload({ customer_email: 'si@x.com' }) },
    ])
    const res = await run()
    expect(res).toEqual({ processed: 2, sent: 1, skipped: 1, failed: 0 })
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(1)
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledWith(expect.objectContaining({ email: 'si@x.com' }))
    expect(ml.upsertEcommerceSubscriber).toHaveBeenCalledTimes(1)
  })

  it('no se puede consultar el Newsletter -> falla cerrado: lanza y no envía nada', async () => {
    newsletterError = { code: '500', message: 'db down' }
    rpcRows([{ payment_attempt_id: 'pa-1', checkout_payload: payload() }])
    await expect(run()).rejects.toThrow()
    expectNothingSentToMailerLite()
  })
})
