import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ABANDONED_CART_STALE_AFTER_HOURS } from '@/lib/constants/abandoned_cart'
import type { WompiCheckoutPayload } from '@/types/database'
import type { CartItem } from '@/types/cart'

// admin_customer_detail_service: resuelve el perfil individual de Admin ->
// Clientes (cuenta por UUID / contacto por email), su historial de pedidos
// y sus carritos abandonados. Todo vía el cliente service_role, que se
// mockea acá. No reimplementa la deduplicación de admin_list_customers ni
// una segunda definición de "carrito abandonado".

const { adminMock } = vi.hoisted(() => ({
  adminMock: { from: vi.fn(), auth: { admin: { getUserById: vi.fn() } } },
}))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => adminMock }))

// Carrito actual: cliente de SESIÓN (RLS admin) + requireAdmin, nunca
// service_role. enrichCartLines se mockea (tiene su propio test);
// computeCartTotals es el real.
const { sessionMock, requireAdminMock, enrichMock } = vi.hoisted(() => ({
  sessionMock: { from: vi.fn() },
  requireAdminMock: vi.fn(),
  enrichMock: vi.fn(),
}))
vi.mock('@/lib/supabase/server', () => ({ createClient: async () => sessionMock }))
vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/cart/cart_enrichment', () => ({ enrichCartLines: enrichMock }))

// Cada from(table) devuelve un builder encadenable cuyo resultado terminal
// (await / .maybeSingle() / .single()) sale de una cola FIFO por tabla.
const queues = new Map<string, Array<{ data: unknown; error: unknown }>>()
function setRows(table: string, rows: unknown, error: unknown = null) {
  const list = queues.get(table) ?? []
  list.push({ data: rows, error })
  queues.set(table, list)
}
function builder(table: string) {
  const result = queues.get(table)?.shift() ?? { data: [], error: null }
  const b: Record<string, unknown> = {}
  const chain = () => b
  for (const m of ['select', 'eq', 'or', 'in', 'is', 'not', 'ilike', 'order', 'limit']) b[m] = vi.fn(chain)
  b.maybeSingle = vi.fn(async () => ({ data: Array.isArray(result.data) ? result.data[0] ?? null : result.data, error: result.error }))
  b.single = vi.fn(async () => ({ data: Array.isArray(result.data) ? result.data[0] ?? null : result.data, error: result.error }))
  b.then = (resolve: (v: unknown) => unknown) => Promise.resolve(result).then(resolve)
  return b
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  queues.clear()
  adminMock.from.mockImplementation((t: string) => builder(t))
  sessionMock.from.mockImplementation((t: string) => builder(t))
  requireAdminMock.mockResolvedValue({ id: 'admin-1' })
  enrichMock.mockResolvedValue([])
  adminMock.auth.admin.getUserById.mockResolvedValue({ data: { user: null }, error: null })
})

afterEach(() => {
  vi.unstubAllGlobals()
})

async function svc() {
  return import('./admin_customer_detail_service')
}

const UUID = '11111111-1111-4111-8111-111111111111'

describe('getAdminCustomerDetail — cuenta (UUID)', () => {
  it('resuelve auth.users + profiles + newsletter en una identidad "account"', async () => {
    adminMock.auth.admin.getUserById.mockResolvedValue({
      data: { user: { id: UUID, email: 'juan@example.com', created_at: '2026-01-02T00:00:00Z', phone: null } },
      error: null,
    })
    setRows('profiles', {
      first_name: 'Juan', second_name: null, last_name: 'Pérez', second_last_name: null,
      phone: '3115555555', role: 'customer',
    })
    setRows('newsletter_subscribers', [{ id: 'ns-1' }]) // isNewsletterConfirmed -> true

    const { getAdminCustomerDetail } = await svc()
    const res = await getAdminCustomerDetail(UUID)

    expect(res).toEqual({
      kind: 'account',
      id: UUID,
      profileId: UUID,
      email: 'juan@example.com',
      fullName: 'Juan Pérez',
      phone: '3115555555',
      role: 'customer',
      newsletterSubscribed: true,
      createdAt: '2026-01-02T00:00:00Z',
    })
  })

  it('UUID sin usuario en auth.users -> null', async () => {
    adminMock.auth.admin.getUserById.mockResolvedValue({ data: { user: null }, error: null })
    const { getAdminCustomerDetail } = await svc()
    expect(await getAdminCustomerDetail(UUID)).toBeNull()
  })

  it('rol no reconocido en profiles -> role null', async () => {
    adminMock.auth.admin.getUserById.mockResolvedValue({
      data: { user: { id: UUID, email: 'x@x.com', created_at: '2026-01-01T00:00:00Z' } },
      error: null,
    })
    setRows('profiles', { first_name: 'X', second_name: null, last_name: null, second_last_name: null, phone: null, role: 'weird' })
    setRows('newsletter_subscribers', [])
    const { getAdminCustomerDetail } = await svc()
    const res = await getAdminCustomerDetail(UUID)
    expect(res?.role).toBeNull()
    expect(res?.newsletterSubscribed).toBe(false)
  })
})

describe('getAdminCustomerDetail — contacto (email)', () => {
  it('email presente solo en newsletter_subscribers -> identidad "contact"', async () => {
    setRows('newsletter_subscribers', [{ email: 'ana@example.com', name: 'Ana', status: 'confirmed', subscribed_at: '2026-02-01T00:00:00Z' }])
    setRows('orders', [])
    setRows('payment_attempts', [])

    const { getAdminCustomerDetail } = await svc()
    const res = await getAdminCustomerDetail('ana@example.com')

    expect(res).toMatchObject({
      kind: 'contact', id: 'ana@example.com', profileId: null,
      email: 'ana@example.com', fullName: 'Ana', role: null, newsletterSubscribed: true,
    })
  })

  it('email sin rastro en ninguna fuente -> null', async () => {
    setRows('newsletter_subscribers', [])
    setRows('orders', [])
    setRows('payment_attempts', [])
    const { getAdminCustomerDetail } = await svc()
    expect(await getAdminCustomerDetail('fantasma@example.com')).toBeNull()
  })

  it('toma teléfono/nombre del pedido cuando el newsletter no los tiene', async () => {
    setRows('newsletter_subscribers', [{ email: 'g@x.com', name: null, status: 'pending', subscribed_at: '2026-03-01T00:00:00Z' }])
    setRows('orders', [{ customer_email: 'g@x.com', customer_name: 'Guest Real', customer_phone: '3001112233', created_at: '2026-03-02T00:00:00Z' }])
    setRows('payment_attempts', [])
    const { getAdminCustomerDetail } = await svc()
    const res = await getAdminCustomerDetail('g@x.com')
    expect(res).toMatchObject({ kind: 'contact', fullName: 'Guest Real', phone: '3001112233', newsletterSubscribed: false })
  })
})

function payload(items: WompiCheckoutPayload['items'], total = 100000): WompiCheckoutPayload {
  return {
    recipient_name: 'R', recipient_document_type: null, recipient_document_number: null,
    shipping_department: 'A', shipping_city: 'M', shipping_address: 'x', shipping_neighborhood: 'c',
    shipping_complement: null, shipping_notes: null, shipping_phone: '3000000000',
    customer_name: 'Juan', customer_email: 'juan@example.com', customer_document: '1', customer_phone: '3115555555',
    subtotal: total, discount: 0, newsletter_discount: 0, newsletter_discount_percentage: null,
    discount_code_id: null, discount_code: null, discount_code_percentage: null, discount_code_amount: 0,
    shipping_cost: 0, total, items,
  }
}
const anItem = (o: Partial<WompiCheckoutPayload['items'][number]> = {}): WompiCheckoutPayload['items'][number] => ({
  variant_id: 'v1', product_id: 'p1', product_type: 'tshirt', quantity: 2, unit_price: 50000,
  product_name: 'Camiseta X', color: 'Negro', size: 'M' as never, image_url: 'https://cdn/x.webp',
  product_reference: 'MDC-1', ...o,
})

describe('getAdminCustomerAbandonedCarts', () => {
  it('mapea items/total y marca enviado a MailerLite + recuperado + isStale', async () => {
    const oldTs = new Date(Date.now() - (ABANDONED_CART_STALE_AFTER_HOURS + 5) * 3_600_000).toISOString()
    setRows('payment_attempts', [
      { id: 'pa-1', created_at: oldTs, updated_at: oldTs, status: 'pending', checkout_payload: payload([anItem({ quantity: 3 })], 150000) },
    ])
    setRows('mailerlite_abandoned_cart_events', [{ payment_attempt_id: 'pa-1', sent_at: '2026-04-01T00:00:00Z' }])
    setRows('checkout_recovery_tokens', [{ payment_attempt_id: 'pa-1', used_at: '2026-04-02T00:00:00Z' }])

    const { getAdminCustomerAbandonedCarts } = await svc()
    const res = await getAdminCustomerAbandonedCarts({ profileId: null, email: 'juan@example.com' })

    expect(res).toHaveLength(1)
    expect(res[0]).toMatchObject({
      paymentAttemptId: 'pa-1', status: 'pending', isStale: true, total: 150000,
      sentToMailerLite: true, mailerliteSentAt: '2026-04-01T00:00:00Z', recovered: true,
    })
    expect(res[0].items[0]).toEqual({
      name: 'Camiseta X', color: 'Negro', size: 'M', quantity: 3, unitPrice: 50000, imageUrl: 'https://cdn/x.webp',
    })
  })

  it('intento reciente -> isStale false; sin evento MailerLite -> sentToMailerLite false; token sin usar -> recovered false', async () => {
    const recentTs = new Date(Date.now() - 60 * 60 * 1000).toISOString()
    setRows('payment_attempts', [
      { id: 'pa-2', created_at: recentTs, updated_at: recentTs, status: 'declined', checkout_payload: payload([anItem()]) },
    ])
    setRows('mailerlite_abandoned_cart_events', [])
    setRows('checkout_recovery_tokens', [{ payment_attempt_id: 'pa-2', used_at: null }])

    const { getAdminCustomerAbandonedCarts } = await svc()
    const res = await getAdminCustomerAbandonedCarts({ profileId: 'x', email: null })

    expect(res[0]).toMatchObject({ isStale: false, sentToMailerLite: false, mailerliteSentAt: null, recovered: false })
  })

  it('sin identidad (ni profileId ni email) -> []', async () => {
    const { getAdminCustomerAbandonedCarts } = await svc()
    expect(await getAdminCustomerAbandonedCarts({ profileId: null, email: null })).toEqual([])
  })
})

const cartItem = (o: Partial<CartItem> = {}): CartItem => ({
  productType: 'tshirt', productId: 'p1', variantId: 'v1', name: 'Camiseta X', reference: 'MDC-0001',
  slug: 'camiseta-x', color: 'Negro', size: 'M' as never, price: 59900, originalPrice: 59900,
  freeShipping: false, image: 'https://cdn/x.webp', quantity: 2, stock: 10, ...o,
})

describe('getAdminCustomerCurrentCart', () => {
  it('carrito activo con productos -> última actividad, líneas enriquecidas y totales de computeCartTotals', async () => {
    setRows('carts', {
      id: 'cart-1',
      last_activity_at: '2026-10-01T15:00:00Z',
      cart_items: [
        { product_type: 'tshirt', product_id: 'p1', variant_id: 'v1', size: 'M', quantity: 2, added_at: '2026-10-01T10:00:00Z' },
        { product_type: 'cap', product_id: 'c1', variant_id: 'cv1', size: 'U', quantity: 1, added_at: '2026-10-01T12:00:00Z' },
      ],
    })
    const tshirt = cartItem()
    const cap = cartItem({ productType: 'cap', productId: 'c1', variantId: 'cv1', name: 'Gorra Y', color: 'Negra', size: 'U' as never, price: 49900, originalPrice: 49900, quantity: 1 })
    enrichMock.mockResolvedValue([cap, tshirt])

    const { getAdminCustomerCurrentCart } = await svc()
    const res = await getAdminCustomerCurrentCart(UUID)

    expect(requireAdminMock).toHaveBeenCalledTimes(1)
    expect(sessionMock.from).toHaveBeenCalledWith('carts')
    expect(adminMock.from).not.toHaveBeenCalled() // nunca service_role
    // Orden de cart_get: línea más reciente primero.
    expect(enrichMock).toHaveBeenCalledWith([
      { productType: 'cap', productId: 'c1', variantId: 'cv1', size: 'U', quantity: 1 },
      { productType: 'tshirt', productId: 'p1', variantId: 'v1', size: 'M', quantity: 2 },
    ])
    expect(res).not.toBeNull()
    expect(res!.lastActivityAt).toBe('2026-10-01T15:00:00Z')
    expect(res!.items).toEqual([cap, tshirt])
    expect(res!.unavailableCount).toBe(0)
    expect(res!.totals).toMatchObject({ itemCount: 3, subtotal: 169700, total: 169700 })
  })

  it('sin carrito activo -> null', async () => {
    setRows('carts', null)
    const { getAdminCustomerCurrentCart } = await svc()
    expect(await getAdminCustomerCurrentCart(UUID)).toBeNull()
    expect(enrichMock).not.toHaveBeenCalled()
  })

  it('carrito activo vacío -> items [] y total 0', async () => {
    setRows('carts', { id: 'cart-1', last_activity_at: '2026-10-01T15:00:00Z', cart_items: [] })
    const { getAdminCustomerCurrentCart } = await svc()
    const res = await getAdminCustomerCurrentCart(UUID)
    expect(res).toMatchObject({ items: [], unavailableCount: 0, totals: { total: 0, itemCount: 0 } })
  })

  it('línea cuyo producto/variante ya no existe -> se descarta y se cuenta en unavailableCount', async () => {
    setRows('carts', {
      id: 'cart-1',
      last_activity_at: '2026-10-01T15:00:00Z',
      cart_items: [
        { product_type: 'tshirt', product_id: 'p1', variant_id: 'v1', size: 'M', quantity: 2, added_at: '2026-10-01T10:00:00Z' },
        { product_type: 'tshirt', product_id: 'borrado', variant_id: 'vx', size: 'L', quantity: 1, added_at: '2026-10-01T11:00:00Z' },
      ],
    })
    enrichMock.mockResolvedValue([cartItem()]) // enrichCartLines descarta la línea huérfana
    const { getAdminCustomerCurrentCart } = await svc()
    const res = await getAdminCustomerCurrentCart(UUID)
    expect(res!.items).toHaveLength(1)
    expect(res!.unavailableCount).toBe(1)
    expect(res!.totals.total).toBe(119800)
  })

  it('no admin -> requireAdmin lanza y no se consulta carts', async () => {
    requireAdminMock.mockRejectedValue(new Error('No autorizado'))
    const { getAdminCustomerCurrentCart } = await svc()
    await expect(getAdminCustomerCurrentCart(UUID)).rejects.toThrow('No autorizado')
    expect(sessionMock.from).not.toHaveBeenCalled()
  })
})
