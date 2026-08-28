import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CartItem } from '@/types/cart'

// Verifica SOLO el cableado de doble escritura de Fase 1: cada mutación del
// store, además de tocar localStorage/sessionStorage (fuente de verdad),
// encola el reflejo server-side. La lógica de la cola/debounce se prueba en
// cart_server_sync.test.ts; acá cart_server_sync está mockeado.

const sync = vi.hoisted(() => ({
  queueCartAdd: vi.fn(),
  queueCartSetQuantity: vi.fn(),
  queueCartRemove: vi.fn(),
  queueCartClear: vi.fn(),
  syncMergeGuestIntoAccount: vi.fn(),
}))

vi.mock('./cart_server_sync', () => sync)

vi.mock('./cart_storage', () => ({
  loadCart: vi.fn(() => []),
  saveCart: vi.fn(),
}))

vi.mock('@/lib/auth/client_identity', () => ({
  GUEST_IDENTITY: 'guest',
  getCurrentIdentity: () => 'guest',
  isIdentityResolved: () => true,
  onIdentityResolved: vi.fn(),
  onIdentityChange: vi.fn(),
}))

function item(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productType: 'tshirt',
    productId: 'p1',
    variantId: 'v1',
    name: 'Camiseta',
    color: 'Negro',
    size: 'M',
    price: 1,
    originalPrice: 1,
    freeShipping: false,
    image: '/x.png',
    quantity: 1,
    stock: 10,
    ...overrides,
  }
}

let store: typeof import('./cart_store')

beforeEach(async () => {
  vi.stubGlobal('window', { addEventListener: vi.fn() })
  for (const fn of Object.values(sync)) fn.mockClear()
  vi.resetModules()
  store = await import('./cart_store')
})

describe('cart_store — cableado de doble escritura (Fase 1)', () => {
  it('addCartItem encola queueCartAdd con el item', () => {
    const it1 = item()
    store.addCartItem(it1)
    expect(sync.queueCartAdd).toHaveBeenCalledWith(it1)
  })

  it('setCartItemQuantity encola la cantidad YA resuelta (clampeada)', () => {
    store.addCartItem(item())
    store.setCartItemQuantity('tshirt', 'p1', 'v1', 'M', 3)
    expect(sync.queueCartSetQuantity).toHaveBeenLastCalledWith('tshirt', 'p1', 'v1', 'M', 3)
  })

  it('setCartItemQuantity a 0 encola 0 (línea eliminada localmente)', () => {
    store.addCartItem(item())
    store.setCartItemQuantity('tshirt', 'p1', 'v1', 'M', 0)
    expect(sync.queueCartSetQuantity).toHaveBeenLastCalledWith('tshirt', 'p1', 'v1', 'M', 0)
  })

  it('removeCartItemFromStore encola queueCartRemove', () => {
    store.addCartItem(item())
    store.removeCartItemFromStore('tshirt', 'p1', 'v1', 'M')
    expect(sync.queueCartRemove).toHaveBeenCalledWith('tshirt', 'p1', 'v1', 'M')
  })

  it('clearCartStore encola queueCartClear', () => {
    store.clearCartStore()
    expect(sync.queueCartClear).toHaveBeenCalledTimes(1)
  })
})
