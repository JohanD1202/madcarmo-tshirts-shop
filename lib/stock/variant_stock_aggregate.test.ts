import { describe, expect, it } from 'vitest'
import { aggregateVariantStock } from './variant_stock_aggregate'
import type { AdminVariantStockRow } from '@/types/database'

const LOW_STOCK_THRESHOLD = 5

function row(overrides: Partial<AdminVariantStockRow> = {}): AdminVariantStockRow {
  return {
    product_type: 'tshirt',
    variant_id: 'variant-1',
    product_id: 'product-1',
    product_name: 'Oversize',
    product_reference: 'MDC-0001',
    color: 'Negro',
    size: 'S',
    image_url: null,
    on_hand: 10,
    reserved: 2,
    is_managed: true,
    stock_updated_at: '2026-08-20T10:00:00Z',
    available: 8,
    is_out_of_stock: false,
    is_low_stock: false,
    ...overrides,
  }
}

describe('aggregateVariantStock', () => {
  it('ninguna variante gestionada: is_managed=false y todo en null (nunca un 0 inventado)', () => {
    const rows = [row({ is_managed: false, on_hand: null, reserved: null, available: null })]

    expect(aggregateVariantStock(rows, LOW_STOCK_THRESHOLD)).toEqual({
      on_hand: null,
      reserved: null,
      available: null,
      is_managed: false,
      is_out_of_stock: false,
      is_low_stock: false,
    })
  })

  it('suma on_hand/reserved solo de las variantes gestionadas, ignorando las no gestionadas', () => {
    const rows = [
      row({ variant_id: 'v1', on_hand: 10, reserved: 2 }),
      row({ variant_id: 'v2', on_hand: 5, reserved: 1 }),
      row({ variant_id: 'v3', is_managed: false, on_hand: null, reserved: null, available: null }),
    ]

    expect(aggregateVariantStock(rows, LOW_STOCK_THRESHOLD)).toEqual({
      on_hand: 15,
      reserved: 3,
      available: 12,
      is_managed: true,
      is_out_of_stock: false,
      is_low_stock: false,
    })
  })

  it('available <= 0 total -> is_out_of_stock, aunque cada variante individual tenga stock', () => {
    const rows = [row({ variant_id: 'v1', on_hand: 3, reserved: 3 }), row({ variant_id: 'v2', on_hand: 2, reserved: 2 })]

    const result = aggregateVariantStock(rows, LOW_STOCK_THRESHOLD)

    expect(result.available).toBe(0)
    expect(result.is_out_of_stock).toBe(true)
    expect(result.is_low_stock).toBe(false)
  })

  it('available > 0 y por debajo del umbral -> is_low_stock', () => {
    const rows = [row({ on_hand: 5, reserved: 2 })]

    const result = aggregateVariantStock(rows, LOW_STOCK_THRESHOLD)

    expect(result.available).toBe(3)
    expect(result.is_low_stock).toBe(true)
    expect(result.is_out_of_stock).toBe(false)
  })

  it('sin filas: se trata igual que "ninguna gestionada"', () => {
    expect(aggregateVariantStock([], LOW_STOCK_THRESHOLD)).toEqual({
      on_hand: null,
      reserved: null,
      available: null,
      is_managed: false,
      is_out_of_stock: false,
      is_low_stock: false,
    })
  })
})
