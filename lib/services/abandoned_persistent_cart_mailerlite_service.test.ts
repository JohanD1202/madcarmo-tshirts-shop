import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CartItem } from '@/types/cart'

// abandoned_persistent_cart_mailerlite_service: pipeline "Carrito Abandonado"
// -> MailerLite E-commerce API, sobre el carrito PERSISTENTE (public.carts)
// de usuarios autenticados. La definición de "abandonado" y las exclusiones
// las decide la RPC list_abandoned_carts_for_mailerlite (mockeada acá). Se
// verifica que el servicio: 1) lee las líneas reales del carrito y las
// enriquece, 2) crea un order `pending` SIN checkout_url (eso lo hace
// `abandoned_cart`, no `abandoned_checkout`), 3) es idempotente por ciclo de
// abandono (activity_at_send), 4) es tolerante a fallos.

const { adminMock } = vi.hoisted(() => ({ adminMock: { rpc: vi.fn(), from: vi.fn() } }))
const ml = vi.hoisted(() => ({
  createPendingEcommerceOrder: vi.fn(),
  setEcommerceCartCheckoutUrl: vi.fn(),
  upsertEcommerceSubscriber: vi.fn(),
}))
const sync = vi.hoisted(() => ({ resolveMailerLiteProductId: vi.fn() }))
const enrich = vi.hoisted(() => ({ enrichCartLines: vi.fn() }))
const recovery = vi.hoisted(() => ({ getProductSlugMap: vi.fn() }))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => adminMock }))
vi.mock('@/lib/mailerlite/ecommerce_client', () => ml)
vi.mock('@/lib/mailerlite/ecommerce_sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/lib/mailerlite/ecommerce_sync')>()
  return { ...actual, resolveMailerLiteProductId: sync.resolveMailerLiteProductId }
})
vi.mock('@/lib/cart/cart_enrichment', () => enrich)
vi.mock('@/lib/services/checkout_recovery_service', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./checkout_recovery_service')>()
  return { ...actual, getProductSlugMap: recovery.getProductSlugMap }
})

// ---- fake del cliente service_role ----
const fromQueue = new Map<string, Array<{ data: unknown; error: unknown }>>()
function setQueue(table: string, results: Array<{ data: unknown; error?: unknown }>) {
  fromQueue.set(table, results.map((r) => ({ data: r.data, error: r.error ?? null })))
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

function cartItem(over: Partial<CartItem> = {}): CartItem {
  return {
    productType: 'tshirt', productId: 'p1', variantId: 'v1', name: 'Camiseta X',
    reference: 'MDC-0001', slug: 'camiseta-x', color: 'Negro', size: 'M' as never,
    price: 59900, originalPrice: 59900, freeShipping: false, image: 'https://cdn/x.webp',
    quantity: 1, stock: 10, ...over,
  }
}

function rpcRows(rows: Array<Partial<{ cart_id: string; profile_id: string; email: string; full_name: string | null; phone: string | null; last_activity_at: string }>>) {
  adminMock.rpc.mockResolvedValue({
    data: rows.map((r) => ({
      cart_id: 'cart-1', profile_id: 'user-1', email: 'juan@example.com',
      full_name: 'Juan Pérez', phone: '3115555555', last_activity_at: '2026-08-01T00:00:00Z', ...r,
    })),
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
  ]
  newsletterError = null
  process.env.NEXT_PUBLIC_SITE_URL = 'https://madcarmo.com'
  adminMock.from.mockImplementation((t: string) => makeBuilder(t))
  adminMock.rpc.mockResolvedValue({ data: [], error: null })
  ml.createPendingEcommerceOrder.mockResolvedValue({ orderId: 'ml-order-1', cartId: 'ml-cart-1' })
  ml.setEcommerceCartCheckoutUrl.mockResolvedValue(undefined)
  ml.upsertEcommerceSubscriber.mockResolvedValue(undefined)
  sync.resolveMailerLiteProductId.mockImplementation(async () => `ml-prod-${Math.random().toString(36).slice(2, 7)}`)
  enrich.enrichCartLines.mockResolvedValue([cartItem()])
  recovery.getProductSlugMap.mockResolvedValue(new Map([['tshirt:p1', 'camiseta-x'], ['tshirt:p2', 'camiseta-y']]))
  // cart_items: por defecto una línea; el enriquecimiento está mockeado aparte.
  setQueue('cart_items', [{ data: [{ product_type: 'tshirt', product_id: 'p1', variant_id: 'v1', size: 'M', quantity: 1 }] }])
})

async function run() {
  const { processAbandonedPersistentCarts } = await import('./abandoned_persistent_cart_mailerlite_service')
  return processAbandonedPersistentCarts()
}

describe('processAbandonedPersistentCarts — envío', () => {
  it('carrito abandonado -> crea order pending y marca sent_at + activity_at_send', async () => {
    rpcRows([{ cart_id: 'cart-1', last_activity_at: '2026-08-01T00:00:00Z' }])
    const res = await run()

    expect(res).toEqual({ processed: 1, sent: 1, skipped: 0, failed: 0 })
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(1)
    const arg = ml.createPendingEcommerceOrder.mock.calls[0][0]
    expect(arg.email).toBe('juan@example.com')
    expect(arg.totalPrice).toBe(59900)
    expect(arg.stage).toBe('cart') // -> automatización "Carrito Abandonado"
    expect(arg.items).toEqual([
      { ecommerce_product_id: expect.any(String), variant: 'Negro · M', quantity: 1, price: 59900 },
    ])
  })

  it('fija checkout_url = <sitio>/carrito (destino del botón autogenerado del correo)', async () => {
    rpcRows([{ cart_id: 'cart-1' }])
    await run()
    expect(ml.setEcommerceCartCheckoutUrl).toHaveBeenCalledWith('ml-cart-1', 'https://madcarmo.com/carrito', 59900)
  })

  it('sincroniza name/phone del suscriptor desde la fila de la RPC', async () => {
    rpcRows([{ cart_id: 'cart-1', full_name: 'Ana Gómez', phone: '3001112222' }])
    await run()
    expect(ml.upsertEcommerceSubscriber).toHaveBeenCalledWith('juan@example.com', {
      name: 'Ana Gómez',
      phone: '3001112222',
    })
  })

  it('la RPC no devuelve nada -> no se envía nada', async () => {
    rpcRows([])
    const res = await run()
    expect(res).toEqual({ processed: 0, sent: 0, skipped: 0, failed: 0 })
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })

  it('varias líneas -> total = suma de price * quantity', async () => {
    rpcRows([{ cart_id: 'cart-1' }])
    enrich.enrichCartLines.mockResolvedValue([
      cartItem({ productId: 'p1', quantity: 2, price: 59900 }),
      cartItem({ productId: 'p2', variantId: 'v2', quantity: 1, price: 45000, color: 'Blanco', size: 'L' as never }),
    ])
    await run()
    const arg = ml.createPendingEcommerceOrder.mock.calls[0][0]
    expect(arg.totalPrice).toBe(59900 * 2 + 45000)
    expect(arg.items.map((i: { variant: string }) => i.variant)).toEqual(['Negro · M', 'Blanco · L'])
  })
})

describe('processAbandonedPersistentCarts — idempotencia', () => {
  it('ya enviado para este ciclo (activity_at_send >= last_activity_at) -> skipped', async () => {
    rpcRows([{ cart_id: 'cart-1', last_activity_at: '2026-08-01T00:00:00Z' }])
    setQueue('mailerlite_abandoned_cart_sends', [
      { data: { sent_at: '2026-08-01T01:00:00Z', activity_at_send: '2026-08-01T00:00:00Z', attempts: 1 } },
    ])
    const res = await run()
    expect(res).toEqual({ processed: 1, sent: 0, skipped: 1, failed: 0 })
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })

  it('reintentos agotados (attempts >= 5) -> skipped', async () => {
    rpcRows([{ cart_id: 'cart-1' }])
    setQueue('mailerlite_abandoned_cart_sends', [{ data: { sent_at: null, activity_at_send: null, attempts: 5 } }])
    const res = await run()
    expect(res.skipped).toBe(1)
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })

  it('carrito modificado después del último envío (last_activity_at avanzó) -> se reenvía', async () => {
    rpcRows([{ cart_id: 'cart-1', last_activity_at: '2026-08-02T00:00:00Z' }])
    setQueue('mailerlite_abandoned_cart_sends', [
      { data: { sent_at: '2026-08-01T01:00:00Z', activity_at_send: '2026-08-01T00:00:00Z', attempts: 1 } },
    ])
    const res = await run()
    expect(res.sent).toBe(1)
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledTimes(1)
  })
})

describe('processAbandonedPersistentCarts — robustez', () => {
  it('carrito sin líneas válidas (productos eliminados) -> failed, no llama a MailerLite', async () => {
    rpcRows([{ cart_id: 'cart-1' }])
    enrich.enrichCartLines.mockResolvedValue([])
    const res = await run()
    expect(res).toEqual({ processed: 1, sent: 0, skipped: 0, failed: 1 })
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
  })

  it('un fallo de MailerLite en un carrito no frena los demás', async () => {
    rpcRows([{ cart_id: 'cart-bad' }, { cart_id: 'cart-ok' }])
    setQueue('cart_items', [
      { data: [{ product_type: 'tshirt', product_id: 'p1', variant_id: 'v1', size: 'M', quantity: 1 }] },
      { data: [{ product_type: 'tshirt', product_id: 'p1', variant_id: 'v1', size: 'M', quantity: 1 }] },
    ])
    ml.createPendingEcommerceOrder
      .mockRejectedValueOnce(new Error('MailerLite 500'))
      .mockResolvedValueOnce({ orderId: 'ml-order-2', cartId: 'ml-cart-2' })
    const res = await run()
    expect(res).toMatchObject({ processed: 2, sent: 1, failed: 1 })
  })
})

// Regla: SOLO suscriptores ACTIVOS (status='confirmed') del Newsletter de
// Madcarmo reciben "Carrito Abandonado". Se cruza por el email de la cuenta
// (newsletter_subscribers.profile_id es best-effort y no se usa).
describe('processAbandonedPersistentCarts — elegibilidad por Newsletter', () => {
  function expectNothingSentToMailerLite() {
    expect(ml.upsertEcommerceSubscriber).not.toHaveBeenCalled()
    expect(ml.createPendingEcommerceOrder).not.toHaveBeenCalled()
    expect(ml.setEcommerceCartCheckoutUrl).not.toHaveBeenCalled()
    expect(enrich.enrichCartLines).not.toHaveBeenCalled()
    expect(adminMock.from.mock.calls.some((c) => c[0] === 'mailerlite_abandoned_cart_sends')).toBe(false)
  }

  it('C: newsletter activo + carrito abandonado -> MailerLite llamado', async () => {
    newsletterRows = [{ email: 'juan@example.com', status: 'confirmed' }]
    rpcRows([{ cart_id: 'cart-1' }])
    const res = await run()
    expect(res).toEqual({ processed: 1, sent: 1, skipped: 0, failed: 0 })
    expect(ml.createPendingEcommerceOrder).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'juan@example.com', stage: 'cart' })
    )
  })

  it('D: newsletter inactivo (unsubscribed / pending / sin fila) + carrito abandonado -> MailerLite NO llamado', async () => {
    newsletterRows = [
      { email: 'juan@example.com', status: 'unsubscribed' },
      { email: 'pendiente@x.com', status: 'pending' },
    ]
    rpcRows([
      { cart_id: 'cart-1', email: 'juan@example.com' },
      { cart_id: 'cart-2', email: 'pendiente@x.com' },
      { cart_id: 'cart-3', email: 'nunca@x.com' },
    ])
    const res = await run()
    expect(res).toEqual({ processed: 3, sent: 0, skipped: 3, failed: 0 })
    expectNothingSentToMailerLite()
  })

  it('E: subscriber existente en MailerLite pero NO en el Newsletter -> NO enviar', async () => {
    newsletterRows = []
    rpcRows([{ cart_id: 'cart-1', email: 'ya-en-mailerlite@x.com' }])
    const res = await run()
    expect(res.sent).toBe(0)
    expectNothingSentToMailerLite()
  })

  it('F: newsletter activo + subscriber inexistente en MailerLite -> elegible', async () => {
    newsletterRows = [{ email: 'nuevo@x.com', status: 'confirmed' }]
    rpcRows([{ cart_id: 'cart-1', email: 'nuevo@x.com' }])
    const res = await run()
    expect(res.sent).toBe(1)
    expect(ml.upsertEcommerceSubscriber).toHaveBeenCalledWith('nuevo@x.com', expect.anything())
  })

  it('G: activo -> se da de baja -> el siguiente carrito abandonado NO se envía', async () => {
    newsletterRows = [{ email: 'juan@example.com', status: 'confirmed' }]
    rpcRows([{ cart_id: 'cart-1', last_activity_at: '2026-08-01T00:00:00Z' }])
    expect((await run()).sent).toBe(1)

    vi.clearAllMocks()
    adminMock.from.mockImplementation((t: string) => makeBuilder(t))
    newsletterRows = [{ email: 'juan@example.com', status: 'unsubscribed' }]
    rpcRows([{ cart_id: 'cart-1', last_activity_at: '2026-08-02T00:00:00Z' }])
    const res2 = await run()
    expect(res2).toEqual({ processed: 1, sent: 0, skipped: 1, failed: 0 })
    expectNothingSentToMailerLite()
  })

  it('match por email case-insensitive, aunque la fila del Newsletter no tenga profile_id', async () => {
    newsletterRows = [{ email: 'juan@example.com', status: 'confirmed' }]
    rpcRows([{ cart_id: 'cart-1', profile_id: 'user-1', email: 'Juan@Example.com' }])
    const res = await run()
    expect(res.sent).toBe(1)
  })

  it('no se puede consultar el Newsletter -> falla cerrado: lanza y no envía nada', async () => {
    newsletterError = { code: '500', message: 'db down' }
    rpcRows([{ cart_id: 'cart-1' }])
    await expect(run()).rejects.toThrow()
    expectNothingSentToMailerLite()
  })
})
