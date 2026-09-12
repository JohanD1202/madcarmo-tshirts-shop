import { describe, expect, it } from 'vitest'
import { buildActivityFeed, type ActivityFeedInput } from './dashboard_activity'

const empty: ActivityFeedInput = {
  newOrders: [],
  orderStatusChanges: [],
  newCustomers: [],
  newReturns: [],
  newPqrsf: [],
}

describe('buildActivityFeed', () => {
  it('funde todas las fuentes y ordena cronológicamente descendente', () => {
    const feed = buildActivityFeed({
      ...empty,
      newOrders: [{ reference: 'MDC-1048', at: '2026-09-06T15:42:00.000Z' }],
      orderStatusChanges: [{ reference: 'MDC-1047', status: 'shipped', at: '2026-09-06T15:31:00.000Z' }],
      newCustomers: [{ label: 'Ana', at: '2026-09-06T15:38:00.000Z' }],
      newReturns: [{ number: 'DEV-MDC-0007', at: '2026-09-06T14:00:00.000Z' }],
      newPqrsf: [{ radicado: 'PQRSF-2026-014', at: '2026-09-06T13:00:00.000Z' }],
    })

    expect(feed.map((e) => e.kind)).toEqual([
      'order_new',
      'customer_new',
      'order_status',
      'return_new',
      'pqrsf_new',
    ])
    expect(feed[0].text).toBe('Nuevo pedido MDC-1048')
    expect(feed[1].text).toBe('Nuevo cliente: Ana')
    expect(feed[2].text).toBe('Pedido MDC-1047 enviado')
    expect(feed[0].href).toBe('/admin/pedidos')
    expect(feed[4].href).toBe('/admin/pqrsf')
  })

  it('descarta cambios de estado que no son "actividad" (confirmed)', () => {
    const feed = buildActivityFeed({
      ...empty,
      orderStatusChanges: [
        { reference: 'MDC-1', status: 'confirmed', at: '2026-09-06T10:00:00.000Z' },
        { reference: 'MDC-2', status: 'delivered', at: '2026-09-06T11:00:00.000Z' },
      ],
    })
    expect(feed).toHaveLength(1)
    expect(feed[0].text).toBe('Pedido MDC-2 entregado')
  })

  it('respeta el límite', () => {
    const feed = buildActivityFeed(
      {
        ...empty,
        newOrders: Array.from({ length: 20 }, (_, i) => ({
          reference: `MDC-${i}`,
          at: `2026-09-06T${String(i % 24).padStart(2, '0')}:00:00.000Z`,
        })),
      },
      5
    )
    expect(feed).toHaveLength(5)
  })

  it('sin ninguna fuente: lista vacía (no inventa actividad)', () => {
    expect(buildActivityFeed(empty)).toEqual([])
  })

  it('nombre de cliente vacío: usa "Nuevo cliente" sin dos puntos', () => {
    const feed = buildActivityFeed({ ...empty, newCustomers: [{ label: '', at: '2026-09-06T10:00:00.000Z' }] })
    expect(feed[0].text).toBe('Nuevo cliente')
  })
})
