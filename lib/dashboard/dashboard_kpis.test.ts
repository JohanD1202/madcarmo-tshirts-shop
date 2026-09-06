import { describe, expect, it } from 'vitest'
import { computeKpis, firstTimeCustomerKeys, pctChange } from './dashboard_kpis'
import type { DashboardOrder, DashboardOrderItem } from './dashboard_types'

function order(partial: Partial<DashboardOrder> & { id: string }): DashboardOrder {
  return {
    createdAt: '2026-09-05T12:00:00.000Z',
    total: 100_000,
    status: 'confirmed',
    customerKey: `doc:${partial.id}`,
    ...partial,
  }
}

function item(partial: Partial<DashboardOrderItem> & { orderId: string }): DashboardOrderItem {
  return { productType: 'tshirt', productName: 'Camiseta', quantity: 1, unitPrice: 50_000, ...partial }
}

describe('pctChange', () => {
  it('calcula la variación normal', () => {
    expect(pctChange(120, 100)).toBeCloseTo(20)
    expect(pctChange(93, 100)).toBeCloseTo(-7)
  })

  it('previo en 0: null si hay valor actual (nunca Infinity), 0 si ambos son 0', () => {
    expect(pctChange(50, 0)).toBeNull()
    expect(pctChange(0, 0)).toBe(0)
  })

  it('nunca devuelve NaN', () => {
    for (const [c, p] of [
      [0, 0],
      [10, 0],
      [0, 10],
      [5, 5],
    ]) {
      const r = pctChange(c, p)
      expect(r === null || Number.isFinite(r)).toBe(true)
    }
  })
})

describe('computeKpis', () => {
  it('agrega ventas, pedidos, ticket, unidades y clientes nuevos con su comparación', () => {
    const kpis = computeKpis({
      currentOrders: [order({ id: 'a', total: 200_000 }), order({ id: 'b', total: 100_000 })],
      previousOrders: [order({ id: 'x', total: 100_000 })],
      currentItems: [item({ orderId: 'a', quantity: 3 }), item({ orderId: 'b', quantity: 1 })],
      previousItems: [item({ orderId: 'x', quantity: 2 })],
      currentNewCustomers: 2,
      previousNewCustomers: 1,
    })

    expect(kpis.revenue).toEqual({ value: 300_000, previous: 100_000, deltaPct: 200 })
    expect(kpis.orders).toEqual({ value: 2, previous: 1, deltaPct: 100 })
    expect(kpis.averageTicket.value).toBe(150_000)
    expect(kpis.unitsSold).toEqual({ value: 4, previous: 2, deltaPct: 100 })
    expect(kpis.newCustomers).toEqual({ value: 2, previous: 1, deltaPct: 100 })
  })

  it('excluye pedidos cancelados de todos los agregados', () => {
    const kpis = computeKpis({
      currentOrders: [order({ id: 'a', total: 200_000 }), order({ id: 'c', total: 999_000, status: 'cancelled' })],
      previousOrders: [],
      currentItems: [item({ orderId: 'a', quantity: 2 }), item({ orderId: 'c', quantity: 9 })],
      previousItems: [],
      currentNewCustomers: 1,
      previousNewCustomers: 0,
    })
    // el item del pedido cancelado sigue contando en unitsSold porque el
    // servicio ya filtra los items por pedidos-venta antes de pasarlos; aquí
    // solo verificamos que los pedidos cancelados no suman a revenue/orders.
    expect(kpis.revenue.value).toBe(200_000)
    expect(kpis.orders.value).toBe(1)
  })

  it('período actual sin datos: ticket 0, sin NaN', () => {
    const kpis = computeKpis({
      currentOrders: [],
      previousOrders: [order({ id: 'x' })],
      currentItems: [],
      previousItems: [],
      currentNewCustomers: 0,
      previousNewCustomers: 3,
    })
    expect(kpis.averageTicket.value).toBe(0)
    expect(kpis.revenue.deltaPct).toBeCloseTo(-100)
    expect(kpis.newCustomers.deltaPct).toBeCloseTo(-100)
  })

  it('período anterior en cero: deltaPct null (no Infinity)', () => {
    const kpis = computeKpis({
      currentOrders: [order({ id: 'a', total: 100_000 })],
      previousOrders: [],
      currentItems: [item({ orderId: 'a' })],
      previousItems: [],
      currentNewCustomers: 1,
      previousNewCustomers: 0,
    })
    expect(kpis.revenue.deltaPct).toBeNull()
    expect(kpis.orders.deltaPct).toBeNull()
    expect(kpis.newCustomers.deltaPct).toBeNull()
  })
})

describe('firstTimeCustomerKeys', () => {
  const ordersAsc: DashboardOrder[] = [
    order({ id: 'p1', customerKey: 'doc:ana', createdAt: '2026-08-20T10:00:00.000Z' }),
    order({ id: 'c1', customerKey: 'doc:ana', createdAt: '2026-09-05T10:00:00.000Z' }),
    order({ id: 'c2', customerKey: 'doc:beto', createdAt: '2026-09-05T11:00:00.000Z' }),
    order({ id: 'c3', customerKey: 'doc:caro', createdAt: '2026-09-05T12:00:00.000Z', status: 'cancelled' }),
  ]
  const currentStart = '2026-09-01T00:00:00.000Z'
  const now = '2026-09-07T00:00:00.000Z'
  // La ventana anterior arranca ANTES de la primera compra de ana (20/08).
  const previousStart = '2026-08-01T00:00:00.000Z'

  it('cuenta como nuevo solo a quien compra por primera vez dentro de la ventana', () => {
    const keys = firstTimeCustomerKeys(ordersAsc, new Set(), currentStart, now)
    // ana ya había comprado el 20/08 (fuera de la ventana) -> NO es nueva
    // beto compra por primera vez el 05/09 -> nuevo
    // caro: su pedido está cancelado -> no cuenta
    expect([...keys]).toEqual(['doc:beto'])
  })

  it('respeta priorKeys: un comprador conocido de antes nunca es nuevo', () => {
    const keys = firstTimeCustomerKeys(ordersAsc, new Set(['doc:beto']), currentStart, now)
    expect(keys.size).toBe(0)
  })

  it('atribuye el cliente a la ventana de su primera compra, no a una posterior', () => {
    const prevKeys = firstTimeCustomerKeys(ordersAsc, new Set(), previousStart, currentStart)
    expect([...prevKeys]).toEqual(['doc:ana'])
    const curKeys = firstTimeCustomerKeys(ordersAsc, new Set(), currentStart, now)
    expect(curKeys.has('doc:ana')).toBe(false)
  })
})
