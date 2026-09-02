import { beforeEach, describe, expect, it, vi } from 'vitest'

// mailerlite_order_settlement_service: cierra en MailerLite (status=complete)
// las órdenes pending cuya identidad ya compró/pagó, para que MailerLite
// cancele la automatización de abandono. La lista de qué cerrar la calcula
// la RPC list_mailerlite_orders_to_settle (mockeada acá).

const { adminMock } = vi.hoisted(() => ({ adminMock: { rpc: vi.fn(), from: vi.fn() } }))
const ml = vi.hoisted(() => ({ completeEcommerceOrder: vi.fn() }))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: () => adminMock }))
vi.mock('@/lib/mailerlite/ecommerce_client', () => ml)

function makeBuilder() {
  const builder: Record<string, unknown> = {}
  const chain = () => builder
  for (const m of ['select', 'update', 'eq']) builder[m] = vi.fn(chain)
  builder.then = (resolve: (v: unknown) => unknown) => Promise.resolve({ data: null, error: null }).then(resolve)
  return builder
}

beforeEach(() => {
  vi.resetModules()
  vi.clearAllMocks()
  adminMock.from.mockImplementation(() => makeBuilder())
  adminMock.rpc.mockResolvedValue({ data: [], error: null })
  ml.completeEcommerceOrder.mockResolvedValue(undefined)
})

async function run() {
  const { settleMailerLitePaidOrders } = await import('./mailerlite_order_settlement_service')
  return settleMailerLitePaidOrders()
}

describe('settleMailerLitePaidOrders', () => {
  it('sin filas -> no hace nada', async () => {
    const res = await run()
    expect(res).toEqual({ processed: 0, settled: 0, failed: 0 })
    expect(ml.completeEcommerceOrder).not.toHaveBeenCalled()
  })

  it('cierra una orden de "payment" y una de "cart", marcando settled_at en la tabla correcta', async () => {
    adminMock.rpc.mockResolvedValue({
      data: [
        { source: 'payment', ref_id: 'pa-1', mailerlite_order_id: 'ml-order-p' },
        { source: 'cart', ref_id: 'cart-1', mailerlite_order_id: 'ml-order-c' },
      ],
      error: null,
    })
    const tables: string[] = []
    adminMock.from.mockImplementation((t: string) => {
      tables.push(t)
      return makeBuilder()
    })

    const res = await run()

    expect(res).toEqual({ processed: 2, settled: 2, failed: 0 })
    expect(ml.completeEcommerceOrder).toHaveBeenCalledWith('ml-order-p')
    expect(ml.completeEcommerceOrder).toHaveBeenCalledWith('ml-order-c')
    expect(tables).toContain('mailerlite_abandoned_cart_events')
    expect(tables).toContain('mailerlite_abandoned_cart_sends')
  })

  it('un fallo de MailerLite no frena los demás', async () => {
    adminMock.rpc.mockResolvedValue({
      data: [
        { source: 'payment', ref_id: 'pa-1', mailerlite_order_id: 'ml-bad' },
        { source: 'cart', ref_id: 'cart-1', mailerlite_order_id: 'ml-ok' },
      ],
      error: null,
    })
    ml.completeEcommerceOrder
      .mockRejectedValueOnce(new Error('MailerLite 500'))
      .mockResolvedValueOnce(undefined)

    const res = await run()
    expect(res).toEqual({ processed: 2, settled: 1, failed: 1 })
  })

  it('propaga un error de la RPC', async () => {
    adminMock.rpc.mockResolvedValue({ data: null, error: { message: 'boom' } })
    await expect(run()).rejects.toThrow(/boom/)
  })
})
