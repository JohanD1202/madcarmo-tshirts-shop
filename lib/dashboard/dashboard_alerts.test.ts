import { describe, expect, it } from 'vitest'
import { buildAlerts, campaignsEndingSoon, type AlertsInput } from './dashboard_alerts'
import type { Campaign } from '@/types/database'

const noAlerts: AlertsInput = {
  ordersToPrepare: 0,
  ordersToShip: 0,
  lowStock: 0,
  outOfStock: 0,
  pqrsfUnanswered: 0,
  returnsPending: 0,
  campaignsEndingSoon: 0,
}

describe('buildAlerts', () => {
  it('sin situaciones: lista vacía (la sección se muestra en positivo)', () => {
    expect(buildAlerts(noAlerts)).toEqual([])
  })

  it('solo incluye lo que tiene conteo > 0', () => {
    const alerts = buildAlerts({ ...noAlerts, ordersToPrepare: 4, lowStock: 3 })
    expect(alerts.map((a) => a.id)).toEqual(['orders-to-prepare', 'low-stock'])
  })

  it('ordena por severidad (crítico → atención → aviso) y luego por conteo', () => {
    const alerts = buildAlerts({
      ...noAlerts,
      ordersToPrepare: 1,
      ordersToShip: 5,
      lowStock: 2,
      returnsPending: 9,
    })
    expect(alerts.map((a) => a.severity)).toEqual(['critical', 'critical', 'warning', 'info'])
    expect(alerts[0].id).toBe('orders-to-ship') // 5 > 1 dentro de "critical"
    expect(alerts.at(-1)?.id).toBe('returns-pending')
  })

  it('cada alerta enlaza a la sección real correspondiente', () => {
    const alerts = buildAlerts({
      ...noAlerts,
      ordersToPrepare: 1,
      ordersToShip: 1,
      lowStock: 1,
      outOfStock: 1,
      pqrsfUnanswered: 1,
      returnsPending: 1,
      campaignsEndingSoon: 1,
    })
    const byId = Object.fromEntries(alerts.map((a) => [a.id, a.href]))
    expect(byId['orders-to-prepare']).toBe('/admin/pedidos?status=confirmed')
    expect(byId['orders-to-ship']).toBe('/admin/pedidos?status=packed')
    expect(byId['low-stock']).toBe('/admin/stock?availability=low_stock')
    expect(byId['out-of-stock']).toBe('/admin/stock?availability=out_of_stock')
    expect(byId['pqrsf-unanswered']).toBe('/admin/pqrsf')
    expect(byId['returns-pending']).toBe('/admin/devoluciones')
    expect(byId['campaigns-ending']).toBe('/admin/campanas')
  })

  it('singular vs plural en las etiquetas', () => {
    expect(buildAlerts({ ...noAlerts, ordersToPrepare: 1 })[0].label).toBe('1 pedido por preparar')
    expect(buildAlerts({ ...noAlerts, ordersToPrepare: 3 })[0].label).toBe('3 pedidos por preparar')
  })
})

describe('campaignsEndingSoon', () => {
  const now = new Date('2026-10-29T12:00:00.000Z')

  function campaign(partial: Partial<Campaign>): Campaign {
    return {
      id: 'c1',
      name: 'Halloween',
      campaign_type: 'halloween',
      starts_at: '2026-10-20T00:00:00.000Z',
      ends_at: '2026-10-31T23:59:00.000Z',
      countdown_text: null,
      is_active: true,
      countdown_bg_color: null,
      countdown_text_color: null,
      hero_title: null,
      hero_subtitle: null,
      created_at: '2026-10-01T00:00:00.000Z',
      updated_at: '2026-10-01T00:00:00.000Z',
      ...partial,
    }
  }

  it('detecta campañas activas que terminan dentro de la ventana', () => {
    const result = campaignsEndingSoon([campaign({})], now, 3)
    expect(result.map((c) => c.id)).toEqual(['c1'])
  })

  it('ignora campañas que terminan más allá de la ventana', () => {
    expect(campaignsEndingSoon([campaign({ ends_at: '2026-11-15T00:00:00.000Z' })], now, 3)).toEqual([])
  })

  it('ignora la campaña "normal" (sin fecha de fin) y las que no están activas', () => {
    expect(campaignsEndingSoon([campaign({ campaign_type: 'normal', ends_at: null })], now, 3)).toEqual([])
    expect(campaignsEndingSoon([campaign({ starts_at: '2026-11-01T00:00:00.000Z', ends_at: '2026-11-02T00:00:00.000Z' })], now, 3)).toEqual([])
  })
})
