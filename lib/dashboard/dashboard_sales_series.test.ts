import { describe, expect, it } from 'vitest'
import { buildSalesSeries } from './dashboard_sales_series'
import type { DashboardRange } from './dashboard_period'
import type { DashboardOrder } from './dashboard_types'

const DAY_MS = 24 * 60 * 60 * 1000

function dayRange(startIso: string, days: number): DashboardRange {
  const start = new Date(startIso).getTime()
  return {
    period: '7d',
    currentStart: new Date(start).toISOString(),
    now: new Date(start + days * DAY_MS).toISOString(),
    previousStart: new Date(start - days * DAY_MS).toISOString(),
    previousEnd: new Date(start).toISOString(),
    bucket: 'day',
    bucketMs: DAY_MS,
  }
}

function order(id: string, createdAt: string, total: number, status: DashboardOrder['status'] = 'confirmed'): DashboardOrder {
  return { id, createdAt, total, status, customerKey: `doc:${id}` }
}

describe('buildSalesSeries', () => {
  const range = dayRange('2026-09-01T00:00:00.000Z', 3)

  it('devuelve un cubo por día, incluidos los que quedan en 0', () => {
    const points = buildSalesSeries(
      [
        order('a', '2026-09-01T08:00:00.000Z', 100_000),
        order('b', '2026-09-01T20:00:00.000Z', 50_000),
        order('c', '2026-09-03T09:00:00.000Z', 30_000),
      ],
      range
    )
    expect(points).toHaveLength(3)
    expect(points.map((p) => p.revenue)).toEqual([150_000, 0, 30_000])
    expect(points.map((p) => p.orders)).toEqual([2, 0, 1])
  })

  it('ignora pedidos cancelados y los que caen fuera de la ventana actual', () => {
    const points = buildSalesSeries(
      [
        order('cancel', '2026-09-01T08:00:00.000Z', 999_000, 'cancelled'),
        order('before', '2026-08-30T08:00:00.000Z', 10_000),
        order('after', '2026-09-05T08:00:00.000Z', 10_000),
        order('ok', '2026-09-02T08:00:00.000Z', 40_000),
      ],
      range
    )
    expect(points.reduce((acc, p) => acc + p.revenue, 0)).toBe(40_000)
  })

  it('sin ventas: todos los cubos en 0 (la gráfica muestra su estado vacío)', () => {
    const points = buildSalesSeries([], range)
    expect(points).toHaveLength(3)
    expect(points.every((p) => p.revenue === 0 && p.orders === 0)).toBe(true)
  })

  it('etiqueta los cubos diarios como DD/MM en hora de Bogotá', () => {
    const points = buildSalesSeries([], range)
    expect(points[0].label).toBe('31/08') // 2026-09-01T00:00Z === 31/08 19:00 Bogotá
  })
})
