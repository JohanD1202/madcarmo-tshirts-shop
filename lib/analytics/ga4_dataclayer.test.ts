import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CartItem } from '@/types/cart'

// Gate de consentimiento: por defecto se simula "aceptado" para que los
// tests de comportamiento de los eventos sigan aplicando; el bloque
// "consentimiento" de más abajo lo alterna a false.
const { hasAnalyticsConsentMock } = vi.hoisted(() => ({ hasAnalyticsConsentMock: vi.fn(() => true) }))
vi.mock('@/lib/consent/consent_store', () => ({
  hasAnalyticsConsent: hasAnalyticsConsentMock,
}))

const { cartItemToGa4Item, pushAddToCart, pushBeginCheckout, pushViewCart, pushViewItem, pushViewItemList, pushViewPromotion } =
  await import('./ga4_dataclayer')

function item(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productType: 'tshirt',
    productId: 'tshirt-1',
    variantId: 'variant-m-negro',
    name: 'Camiseta X',
    reference: 'MDC-0001',
    color: 'Negro',
    size: 'M',
    price: 59900,
    originalPrice: 59900,
    freeShipping: false,
    image: '/image.png',
    quantity: 1,
    stock: 10,
    ...overrides,
  }
}

// dataLayer real del navegador — se stubea como un array plano (mismo
// patrón que cart_store.test.ts usa para `window`).
function dataLayer(): Record<string, unknown>[] {
  return (window as unknown as { dataLayer: Record<string, unknown>[] }).dataLayer
}

beforeEach(() => {
  ;(globalThis as { window?: unknown }).window = { dataLayer: undefined }
  hasAnalyticsConsentMock.mockReturnValue(true)
})

describe('cartItemToGa4Item', () => {
  it('usa la referencia comercial (MDC-XXXX) como item_id, nunca el UUID de variante', () => {
    const result = cartItemToGa4Item(item())

    expect(result.item_id).toBe('MDC-0001')
    expect(result.item_id).not.toBe('variant-m-negro')
    expect(result.item_id).not.toBe('tshirt-1')
  })

  it('fallback a productId solo si no hay reference (líneas de carrito anteriores a ese campo)', () => {
    const result = cartItemToGa4Item(item({ reference: undefined }))

    expect(result.item_id).toBe('tshirt-1')
  })

  it('item_variant combina color y talla', () => {
    const result = cartItemToGa4Item(item({ color: 'Negro', size: 'M' }))
    expect(result.item_variant).toBe('Negro / M')
  })

  it('sin color (Combo) — item_variant es solo la talla', () => {
    const result = cartItemToGa4Item(item({ color: '', size: 'L' }))
    expect(result.item_variant).toBe('L')
  })

  it('quantityOverride reemplaza la cantidad de la línea (uso: add_to_cart con cantidad clampeada)', () => {
    const result = cartItemToGa4Item(item({ quantity: 5 }), 2)
    expect(result.quantity).toBe(2)
  })
})

describe('pushViewItem / pushAddToCart / pushViewCart / pushBeginCheckout', () => {
  it('view_item: un solo push de reset + un solo push de evento, sin quantity inventada más allá de 1', () => {
    pushViewItem({ item_id: 'MDC-0001', item_name: 'Camiseta X', item_category: 'tshirt', price: 59900 })

    expect(dataLayer()).toEqual([
      { ecommerce: null },
      {
        event: 'view_item',
        ecommerce: {
          currency: 'COP',
          value: 59900,
          items: [{ item_id: 'MDC-0001', item_name: 'Camiseta X', item_category: 'tshirt', price: 59900, quantity: 1 }],
        },
      },
    ])
  })

  it('cada evento resetea `ecommerce` antes de empujar el siguiente (nunca hereda campos del anterior)', () => {
    pushAddToCart(cartItemToGa4Item(item({ quantity: 2 })))
    pushViewCart([cartItemToGa4Item(item())], 59900)

    const layer = dataLayer()
    expect(layer).toHaveLength(4)
    expect(layer[0]).toEqual({ ecommerce: null })
    expect(layer[1].event).toBe('add_to_cart')
    expect(layer[2]).toEqual({ ecommerce: null })
    expect(layer[3].event).toBe('view_cart')
  })

  it('add_to_cart: value = price * quantity de la línea recibida', () => {
    pushAddToCart(cartItemToGa4Item(item({ quantity: 2 })))

    const layer = dataLayer()
    const ecommerce = layer[1].ecommerce as { value: number }
    expect(ecommerce.value).toBe(59900 * 2)
  })

  it('begin_checkout: incluye todos los items del carrito y el total dado', () => {
    const items = [cartItemToGa4Item(item()), cartItemToGa4Item(item({ productId: 'tshirt-2', reference: 'MDC-0002', quantity: 2 }))]
    pushBeginCheckout(items, 12345)

    const layer = dataLayer()
    const ecommerce = layer[1].ecommerce as { value: number; items: unknown[] }
    expect(ecommerce.value).toBe(12345)
    expect(ecommerce.items).toHaveLength(2)
  })

  it('nunca lanza si window/dataLayer no existen (SSR / entorno sin navegador)', () => {
    ;(globalThis as { window?: unknown }).window = undefined
    expect(() => pushViewItem({ item_id: 'MDC-0001', item_name: 'X', item_category: 'tshirt', price: 100 })).not.toThrow()
  })
})

describe('gate de consentimiento', () => {
  it('sin consentimiento de analítica NO se empuja NINGÚN evento al dataLayer', () => {
    hasAnalyticsConsentMock.mockReturnValue(false)

    pushViewItem({ item_id: 'MDC-0001', item_name: 'X', item_category: 'tshirt', price: 100 })
    pushAddToCart(cartItemToGa4Item(item()))
    pushViewCart([cartItemToGa4Item(item())], 59900)
    pushBeginCheckout([cartItemToGa4Item(item())], 59900)
    pushViewItemList({ listId: 'home', listName: 'Home', items: [{ ...cartItemToGa4Item(item()), index: 0 }] })
    pushViewPromotion({ promotion_id: 'promo-1', promotion_name: 'Campaña' })

    expect(dataLayer()).toBeUndefined()
  })

  it('al conceder el consentimiento los eventos vuelven a empujarse', () => {
    hasAnalyticsConsentMock.mockReturnValue(false)
    pushViewItem({ item_id: 'MDC-0001', item_name: 'X', item_category: 'tshirt', price: 100 })
    expect(dataLayer()).toBeUndefined()

    hasAnalyticsConsentMock.mockReturnValue(true)
    pushViewItem({ item_id: 'MDC-0001', item_name: 'X', item_category: 'tshirt', price: 100 })
    expect(dataLayer()).toHaveLength(2)
    expect(dataLayer()[1].event).toBe('view_item')
  })
})
