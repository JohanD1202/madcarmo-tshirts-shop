import { describe, expect, it } from 'vitest'
import {
  buildSalesByType,
  buildTopProducts,
  isProductRankSort,
  PRODUCT_RANK_SORTS,
} from './dashboard_products'
import type { DashboardOrderItem } from './dashboard_types'

function item(partial: Partial<DashboardOrderItem>): DashboardOrderItem {
  return {
    orderId: 'o1',
    productType: 'tshirt',
    productName: 'Camiseta',
    quantity: 1,
    unitPrice: 50_000,
    ...partial,
  }
}

describe('isProductRankSort', () => {
  it('acepta solo "unidades" y "facturacion"', () => {
    expect(PRODUCT_RANK_SORTS).toEqual(['unidades', 'facturacion'])
    expect(isProductRankSort('unidades')).toBe(true)
    expect(isProductRankSort('facturacion')).toBe(true)
    expect(isProductRankSort('precio')).toBe(false)
    expect(isProductRankSort(undefined)).toBe(false)
  })
})

describe('buildTopProducts', () => {
  const items = [
    item({ productName: 'Oversize Negra', quantity: 10, unitPrice: 60_000 }),
    item({ productName: 'Oversize Negra', quantity: 5, unitPrice: 60_000 }),
    item({ productName: 'Gorra Trucker', productType: 'cap', quantity: 20, unitPrice: 40_000 }),
    item({ productName: 'Combo Pareja', productType: 'combo', quantity: 3, unitPrice: 150_000 }),
  ]

  it('agrupa por nombre y ordena por unidades', () => {
    const top = buildTopProducts(items, 'unidades', 5)
    expect(top.map((p) => p.name)).toEqual(['Gorra Trucker', 'Oversize Negra', 'Combo Pareja'])
    expect(top[1]).toMatchObject({ name: 'Oversize Negra', units: 15, revenue: 900_000 })
  })

  it('ordena por facturación cuando se pide', () => {
    const top = buildTopProducts(items, 'facturacion', 5)
    // Oversize 900k, Gorra 800k, Combo 450k
    expect(top.map((p) => p.name)).toEqual(['Oversize Negra', 'Gorra Trucker', 'Combo Pareja'])
  })

  it('respeta el límite', () => {
    expect(buildTopProducts(items, 'unidades', 2)).toHaveLength(2)
  })

  it('sin items: lista vacía', () => {
    expect(buildTopProducts([], 'unidades')).toEqual([])
  })
})

describe('buildSalesByType', () => {
  it('reparte la facturación y SIEMPRE devuelve las 3 filas, ordenadas por facturación', () => {
    const result = buildSalesByType([
      item({ productType: 'tshirt', quantity: 2, unitPrice: 50_000 }), // 100k
      item({ productType: 'combo', quantity: 1, unitPrice: 300_000 }), // 300k
      item({ productType: 'cap', quantity: 1, unitPrice: 100_000 }), // 100k
    ])
    expect(result.totalRevenue).toBe(500_000)
    expect(result.rows.map((r) => r.type)).toEqual(['combo', 'tshirt', 'cap'])
    expect(result.rows[0].sharePct).toBeCloseTo(60)
    expect(result.rows.find((r) => r.type === 'tshirt')?.sharePct).toBeCloseTo(20)
  })

  it('cero ventas: 3 filas en 0 y sharePct 0 (nunca NaN)', () => {
    const result = buildSalesByType([])
    expect(result.rows).toHaveLength(3)
    expect(result.rows.every((r) => r.revenue === 0 && r.units === 0 && r.sharePct === 0)).toBe(true)
    expect(result.totalRevenue).toBe(0)
  })
})
