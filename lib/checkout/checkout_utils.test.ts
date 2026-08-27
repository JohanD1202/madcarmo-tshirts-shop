import { describe, expect, it } from 'vitest'
import type { CartItem } from '@/types/cart'
import { computeCheckoutSummary } from './checkout_utils'

// computeCheckoutSummary calcula la VISTA PREVIA del cupón para el
// checkout (nunca lo que realmente se cobra, ver prepare_wompi_payment) —
// estos tests cubren que el checkout normal sin cupón sigue funcionando
// exactamente igual (requisito 20) y que la vista previa del cupón se
// calcula sobre el subtotal ya neto de promociones de producto, igual
// criterio que el servidor.
function makeItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productType: 'tshirt',
    productId: 'tshirt-1',
    variantId: 'variant-m-negro',
    name: 'Camiseta X',
    reference: 'MDC-0001',
    color: 'Negro',
    size: 'M',
    price: 50000,
    originalPrice: 50000,
    freeShipping: false,
    image: '/image.png',
    quantity: 1,
    stock: 10,
    ...overrides,
  }
}

describe('computeCheckoutSummary', () => {
  it('checkout normal sin cupón -> discountCodeAmount 0, total sin cambios (requisito 20)', () => {
    const summary = computeCheckoutSummary([makeItem({ quantity: 2 })])

    expect(summary.discountCodeAmount).toBe(0)
    expect(summary.discountCodePercent).toBe(0)
    expect(summary.discountCodeApplied).toBeNull()
    expect(summary.total).toBe(100000)
  })

  it('cupón percentage aplicado -> descuento calculado sobre el subtotal ya neto de promociones', () => {
    const summary = computeCheckoutSummary(
      [makeItem({ quantity: 1, price: 50000, originalPrice: 50000 }), makeItem({ variantId: 'variant-l-negro', size: 'L', price: 40000, originalPrice: 50000 })],
      { code: 'MADCARMO10', discountType: 'percentage', discountValue: 10 }
    )

    // Subtotal neto de promociones: 50000 + 40000 = 90000. 10% = 9000.
    expect(summary.discountCodeAmount).toBe(9000)
    expect(summary.discountCodePercent).toBe(10)
    expect(summary.discountCodeApplied).toBe('MADCARMO10')
    expect(summary.total).toBe(90000 - 9000)
  })

  it('cupón fixed_amount aplicado -> resta el monto fijo, nunca por debajo de 0', () => {
    const summary = computeCheckoutSummary([makeItem({ price: 5000, originalPrice: 5000 })], {
      code: 'FIJO5000',
      discountType: 'fixed_amount',
      discountValue: 20000,
    })

    expect(summary.discountCodeAmount).toBe(5000)
    expect(summary.total).toBe(0)
  })

  it('quitar el cupón (null) vuelve al total original', () => {
    const items = [makeItem()]
    const withCoupon = computeCheckoutSummary(items, { code: 'MADCARMO10', discountType: 'percentage', discountValue: 10 })
    const withoutCoupon = computeCheckoutSummary(items, null)

    expect(withCoupon.total).toBeLessThan(withoutCoupon.total)
    expect(withoutCoupon.total).toBe(50000)
  })
})
