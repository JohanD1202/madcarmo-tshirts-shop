import { describe, expect, it } from 'vitest'
import { resolveShipping, isFreeShippingCity } from './shipping_engine'
import { STANDARD_SHIPPING_COST, FREE_SHIPPING_THRESHOLD } from './shipping_config'

// Motor de envío (función pura). Regla comercial:
//   1. promoción de envío gratis vigente -> gratis
//   2. subtotal >= FREE_SHIPPING_THRESHOLD -> gratis
//   3. ciudad con envío gratis (Tuluá) -> gratis
//   4. resto -> STANDARD_SHIPPING_COST
// prepare_wompi_payment (20261006000000) reproduce esta misma regla server-side.

describe('resolveShipping', () => {
  describe('Tuluá', () => {
    it('pedido menor al umbral -> envío gratis (local_city)', () => {
      const q = resolveShipping({ subtotal: 100000, city: 'Tuluá' })
      expect(q).toEqual({ shippingCost: 0, isFree: true, reason: 'local_city', cityResolved: true })
    })

    it('pedido exactamente en el umbral -> gratis (gana el umbral, order_threshold)', () => {
      const q = resolveShipping({ subtotal: FREE_SHIPPING_THRESHOLD, city: 'Tuluá' })
      expect(q.isFree).toBe(true)
      expect(q.shippingCost).toBe(0)
      expect(q.reason).toBe('order_threshold')
    })

    it('pedido mayor al umbral -> gratis', () => {
      const q = resolveShipping({ subtotal: 400000, city: 'Tuluá' })
      expect(q.isFree).toBe(true)
      expect(q.shippingCost).toBe(0)
    })

    it('reconoce la ciudad sin importar tildes / mayúsculas', () => {
      for (const city of ['Tuluá', 'tulua', 'TULUA', '  Tuluá  ', 'TULUÁ']) {
        expect(resolveShipping({ subtotal: 50000, city }).isFree).toBe(true)
      }
    })
  })

  describe('otras ciudades', () => {
    it('pedido menor al umbral -> tarifa estándar', () => {
      const q = resolveShipping({ subtotal: 100000, city: 'Bogotá' })
      expect(q).toEqual({
        shippingCost: STANDARD_SHIPPING_COST,
        isFree: false,
        reason: 'standard',
        cityResolved: true,
      })
    })

    it('pedido exactamente en el umbral -> gratis', () => {
      const q = resolveShipping({ subtotal: FREE_SHIPPING_THRESHOLD, city: 'Cali' })
      expect(q.isFree).toBe(true)
      expect(q.shippingCost).toBe(0)
      expect(q.reason).toBe('order_threshold')
    })

    it('pedido mayor al umbral -> gratis', () => {
      const q = resolveShipping({ subtotal: FREE_SHIPPING_THRESHOLD + 1, city: 'Medellín' })
      expect(q.isFree).toBe(true)
      expect(q.shippingCost).toBe(0)
    })
  })

  describe('promoción de envío gratis', () => {
    it('gana sobre la tarifa estándar aunque el pedido sea menor al umbral y no sea Tuluá', () => {
      const q = resolveShipping({ subtotal: 50000, city: 'Bogotá', hasFreeShippingPromo: true })
      expect(q).toEqual({ shippingCost: 0, isFree: true, reason: 'free_shipping_promo', cityResolved: true })
    })
  })

  describe('casos límite', () => {
    it('ciudad vacía -> tarifa estándar pero cityResolved=false (el checkout muestra "por calcular")', () => {
      const q = resolveShipping({ subtotal: 100000, city: '' })
      expect(q.cityResolved).toBe(false)
      expect(q.isFree).toBe(false)
      expect(q.reason).toBe('standard')
    })

    it('ciudad vacía pero pedido sobre el umbral -> gratis (no depende de la ciudad)', () => {
      const q = resolveShipping({ subtotal: 300000, city: '' })
      expect(q.isFree).toBe(true)
      expect(q.reason).toBe('order_threshold')
    })

    it('carrito vacío (subtotal 0) sin ciudad -> estándar', () => {
      const q = resolveShipping({ subtotal: 0, city: '' })
      expect(q.isFree).toBe(false)
      expect(q.shippingCost).toBe(STANDARD_SHIPPING_COST)
    })

    it('carrito vacío en Tuluá -> gratis', () => {
      expect(resolveShipping({ subtotal: 0, city: 'Tuluá' }).isFree).toBe(true)
    })
  })
})

describe('isFreeShippingCity', () => {
  it('true para Tuluá en cualquier formato, false para el resto y para vacío', () => {
    expect(isFreeShippingCity('Tuluá')).toBe(true)
    expect(isFreeShippingCity('tulua')).toBe(true)
    expect(isFreeShippingCity('Bogotá')).toBe(false)
    expect(isFreeShippingCity('')).toBe(false)
  })
})
