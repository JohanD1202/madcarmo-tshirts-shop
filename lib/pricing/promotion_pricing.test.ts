import { describe, expect, it } from 'vitest'
import { computeDiscountedPrice } from './promotion_pricing'
import type { Promotion } from '@/types/database'

// computeDiscountedPrice decide qué precio se muestra en toda la tienda
// (ProductCard, CapCard, ficha de producto) a partir de las promociones ya
// resueltas por el caller (se asume que quien llama ya filtró por vigencia
// active/starts_at/ends_at — esta función no lo hace, ver comentario en
// promotion_pricing.ts). Sin test hasta ahora pese a ser lógica de precio
// real, no solo un detalle visual.
function makePromotion(overrides: Partial<Promotion> = {}): Promotion {
  return {
    id: 'promo-1',
    name: 'Promo',
    description: null,
    discount_type: 'percentage',
    discount_value: 10,
    starts_at: null,
    ends_at: null,
    active: true,
    created_at: '2026-01-01T00:00:00Z',
    campaign_id: null,
    use_campaign_schedule: false,
    applies_to_all_tshirts: false,
    applies_to_all_caps: false,
    applies_to_all_combos: false,
    ...overrides,
  }
}

describe('computeDiscountedPrice', () => {
  it('sin promociones -> precio final = precio base, sin descuento', () => {
    const result = computeDiscountedPrice(100000, [])
    expect(result).toEqual({
      finalPrice: 100000,
      originalPrice: 100000,
      hasDiscount: false,
      discountType: null,
      discountValue: null,
      discountLabel: null,
      freeShipping: false,
    })
  })

  it('percentage: reduce el precio en el % indicado y arma el label', () => {
    const result = computeDiscountedPrice(100000, [makePromotion({ discount_type: 'percentage', discount_value: 20 })])
    expect(result.finalPrice).toBe(80000)
    expect(result.hasDiscount).toBe(true)
    expect(result.discountLabel).toBe('20% OFF')
  })

  it('fixed_amount: resta el monto fijo', () => {
    const result = computeDiscountedPrice(100000, [makePromotion({ discount_type: 'fixed_amount', discount_value: 15000 })])
    expect(result.finalPrice).toBe(85000)
    expect(result.discountLabel).toBe('$15.000 OFF')
  })

  it('fixed_amount mayor al precio -> nunca queda negativo (clamp a 0)', () => {
    const result = computeDiscountedPrice(10000, [makePromotion({ discount_type: 'fixed_amount', discount_value: 50000 })])
    expect(result.finalPrice).toBe(0)
  })

  it('percentage > 100 (dato inconsistente) -> tampoco queda negativo', () => {
    const result = computeDiscountedPrice(10000, [makePromotion({ discount_type: 'percentage', discount_value: 150 })])
    expect(result.finalPrice).toBe(0)
  })

  it('free_shipping por sí sola: activa el flag pero NUNCA reduce el precio (hasDiscount sigue false)', () => {
    const result = computeDiscountedPrice(100000, [makePromotion({ discount_type: 'free_shipping', discount_value: 0 })])
    expect(result).toMatchObject({ finalPrice: 100000, hasDiscount: false, freeShipping: true })
  })

  it('no acumulativo: varias promociones que reducen precio -> se aplica SOLO la que da el precio final más bajo, nunca la suma de ambas', () => {
    const result = computeDiscountedPrice(100000, [
      makePromotion({ id: 'promo-10', discount_type: 'percentage', discount_value: 10 }), // -> 90000
      makePromotion({ id: 'promo-30', discount_type: 'percentage', discount_value: 30 }), // -> 70000 (mejor)
    ])
    expect(result.finalPrice).toBe(70000)
    expect(result.discountValue).toBe(30)
  })

  it('combinación válida: free_shipping + un descuento de precio a la vez -> ambos efectos aplican, sin mezclarse (freeShipping true Y finalPrice descontado)', () => {
    const result = computeDiscountedPrice(100000, [
      makePromotion({ id: 'promo-ship', discount_type: 'free_shipping', discount_value: 0 }),
      makePromotion({ id: 'promo-pct', discount_type: 'percentage', discount_value: 25 }),
    ])
    expect(result.freeShipping).toBe(true)
    expect(result.hasDiscount).toBe(true)
    expect(result.finalPrice).toBe(75000)
  })
})
