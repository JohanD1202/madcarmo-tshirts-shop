import { describe, expect, it } from 'vitest'
import type { CartItem } from '@/types/cart'
import { computeCheckoutSummary } from './checkout_utils'
import { STANDARD_SHIPPING_COST, FREE_SHIPPING_THRESHOLD } from '@/lib/shipping/shipping_config'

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

  // ---- Envío (lib/shipping) integrado en el resumen del checkout ----
  describe('envío', () => {
    it('sin ciudad elegida -> "por calcular" (shippingCost null), no se suma al total', () => {
      const s = computeCheckoutSummary([makeItem({ quantity: 2 })]) // 100.000 < umbral
      expect(s.shippingCost).toBeNull()
      expect(s.shippingReason).toBeNull()
      expect(s.freeShipping).toBe(false)
      expect(s.total).toBe(100000)
    })

    it('ciudad distinta + pedido bajo el umbral -> tarifa estándar sumada al total', () => {
      const s = computeCheckoutSummary([makeItem({ quantity: 2 })], null, 'Bogotá')
      expect(s.shippingCost).toBe(STANDARD_SHIPPING_COST)
      expect(s.freeShipping).toBe(false)
      expect(s.shippingReason).toBe('standard')
      // Subtotal 100.000 + Envío 20.000 - Descuentos 0 = 120.000
      expect(s.total).toBe(100000 + STANDARD_SHIPPING_COST)
    })

    it('Tuluá + pedido bajo el umbral -> envío gratis', () => {
      const s = computeCheckoutSummary([makeItem({ quantity: 2 })], null, 'Tuluá')
      expect(s.shippingCost).toBe(0)
      expect(s.freeShipping).toBe(true)
      expect(s.shippingReason).toBe('local_city')
      expect(s.total).toBe(100000)
    })

    it('ciudad distinta + pedido en el umbral -> envío gratis', () => {
      const qty = FREE_SHIPPING_THRESHOLD / 50000 // price 50.000 por unidad
      const s = computeCheckoutSummary([makeItem({ quantity: qty })], null, 'Cali')
      expect(s.subtotal).toBe(FREE_SHIPPING_THRESHOLD)
      expect(s.freeShipping).toBe(true)
      expect(s.shippingCost).toBe(0)
      expect(s.shippingReason).toBe('order_threshold')
      expect(s.total).toBe(FREE_SHIPPING_THRESHOLD)
    })

    it('Tuluá + pedido sobre el umbral -> envío gratis', () => {
      const s = computeCheckoutSummary([makeItem({ quantity: 10 })], null, 'Tuluá') // 500.000
      expect(s.freeShipping).toBe(true)
      expect(s.shippingCost).toBe(0)
      expect(s.total).toBe(500000)
    })

    it('promoción de envío gratis en un item -> gratis aunque sea otra ciudad y pedido bajo', () => {
      const s = computeCheckoutSummary([makeItem({ freeShipping: true })], null, 'Bogotá') // 50.000
      expect(s.freeShipping).toBe(true)
      expect(s.shippingCost).toBe(0)
      expect(s.shippingReason).toBe('free_shipping_promo')
      expect(s.total).toBe(50000)
    })

    it('Subtotal + Envío - Descuentos = Total (con cupón y tarifa estándar)', () => {
      const s = computeCheckoutSummary(
        [makeItem({ quantity: 1, price: 50000, originalPrice: 50000 }), makeItem({ variantId: 'l', size: 'L', price: 40000, originalPrice: 50000 })],
        { code: 'MADCARMO10', discountType: 'percentage', discountValue: 10 },
        'Bogotá'
      )
      // subtotal neto de promociones de producto: 90.000; cupón 10% = 9.000; envío 20.000
      expect(s.discountCodeAmount).toBe(9000)
      expect(s.shippingCost).toBe(STANDARD_SHIPPING_COST)
      expect(s.total).toBe(90000 - 9000 + STANDARD_SHIPPING_COST)
    })

    it('carrito vacío -> total 0, sin cobrar envío', () => {
      const s = computeCheckoutSummary([], null, 'Bogotá')
      expect(s.total).toBe(0)
      // Carrito vacío: no hay nada que enviar (el checkout ni siquiera llega
      // a este punto — muestra EmptyCart). Nunca cobra envío ni queda negativo.
      expect(s.shippingCost).toBeNull()
      expect(s.freeShipping).toBe(false)
    })

    it('cambiar la ciudad recalcula el envío (Bogotá -> Tuluá)', () => {
      const items = [makeItem({ quantity: 2 })]
      const bogota = computeCheckoutSummary(items, null, 'Bogotá')
      const tulua = computeCheckoutSummary(items, null, 'Tuluá')
      expect(bogota.total).toBe(100000 + STANDARD_SHIPPING_COST)
      expect(tulua.total).toBe(100000)
    })

    it('cambiar el subtotal cruza el umbral y vuelve gratis (Bogotá)', () => {
      const under = computeCheckoutSummary([makeItem({ quantity: 4 })], null, 'Bogotá') // 200.000
      const over = computeCheckoutSummary([makeItem({ quantity: 6 })], null, 'Bogotá') // 300.000
      expect(under.shippingCost).toBe(STANDARD_SHIPPING_COST)
      expect(over.shippingCost).toBe(0)
      expect(over.freeShipping).toBe(true)
    })
  })
})
