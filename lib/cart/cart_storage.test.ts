import { afterEach, describe, expect, it, vi } from 'vitest'
import { GUEST_IDENTITY } from '@/lib/auth/client_identity'
import { loadCart } from './cart_storage'

// loadCart/saveCart dependen de `window` (sessionStorage para invitado,
// localStorage para cuenta autenticada, ver storageFor en cart_storage.ts)
// — el entorno de tests de este proyecto es Node puro (ver vitest.config.ts:
// "sin plugin de React/JSX a propósito"), así que `window` no existe acá.
// Se stubea un Storage mínimo (Map-backed) en vez de traer jsdom solo para
// esto: loadCart/saveCart no tocan el DOM, únicamente getItem/setItem.
function makeFakeStorage(): Storage {
  const store = new Map<string, string>()
  return {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => void store.set(key, value),
    removeItem: (key: string) => void store.delete(key),
    clear: () => store.clear(),
    key: () => null,
    get length() {
      return store.size
    },
  } as Storage
}

describe('loadCart — normalización de productType al hidratar desde storage', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  // Regresión: al recargar la página (o abrir una pestaña nueva) con un
  // Combo ya en el carrito, loadCart lo pasaba por normalizeCartItem, que
  // solo reconocía 'cap' como productType válido y forzaba cualquier otro
  // valor — incluido 'combo' — a 'tshirt'. CartItemRow.tsx entonces armaba
  // el link de "Ver detalle" contra /producto/{slug} en vez de
  // /combos/{slug}, un 404 porque ese slug no existe en la tabla tshirt.
  it('preserva productType "combo" de una línea ya guardada, sin degradarla a "tshirt"', () => {
    const sessionStorage = makeFakeStorage()
    vi.stubGlobal('window', { sessionStorage, localStorage: makeFakeStorage() })

    const storedItem = {
      productType: 'combo',
      productId: 'combo-1',
      variantId: 'combo-1',
      name: 'Combo Street',
      slug: 'combo-street',
      reference: 'MDC-C0001',
      color: '',
      size: 'M',
      price: 99000,
      originalPrice: 99000,
      freeShipping: false,
      image: '/image.png',
      quantity: 1,
      stock: 10,
    }
    sessionStorage.setItem(`madcarmo:cart:${GUEST_IDENTITY}`, JSON.stringify([storedItem]))

    const items = loadCart(GUEST_IDENTITY)

    expect(items).toHaveLength(1)
    expect(items[0].productType).toBe('combo')
    expect(items[0].slug).toBe('combo-street')
  })

  it('preserva productType "cap" (comportamiento ya existente, sin regresión)', () => {
    const sessionStorage = makeFakeStorage()
    vi.stubGlobal('window', { sessionStorage, localStorage: makeFakeStorage() })

    const storedItem = {
      productType: 'cap',
      productId: 'cap-1',
      variantId: 'variant-1',
      name: 'Gorra Classic',
      slug: 'gorra-classic',
      reference: 'MDCG-0001',
      color: 'Negro',
      size: 'U',
      price: 45000,
      originalPrice: 45000,
      freeShipping: false,
      image: '/image.png',
      quantity: 1,
      stock: 10,
    }
    sessionStorage.setItem(`madcarmo:cart:${GUEST_IDENTITY}`, JSON.stringify([storedItem]))

    const items = loadCart(GUEST_IDENTITY)

    expect(items[0].productType).toBe('cap')
  })

  it('un item legacy sin productType sigue cayendo a "tshirt" (comportamiento ya existente, sin regresión)', () => {
    const sessionStorage = makeFakeStorage()
    vi.stubGlobal('window', { sessionStorage, localStorage: makeFakeStorage() })

    const legacyItem = {
      tshirtId: 'tshirt-1',
      variantId: 'variant-1',
      name: 'Camiseta Vieja',
      color: 'Negro',
      size: 'M',
      price: 50000,
      image: '/image.png',
      quantity: 1,
      stock: 10,
    }
    sessionStorage.setItem(`madcarmo:cart:${GUEST_IDENTITY}`, JSON.stringify([legacyItem]))

    const items = loadCart(GUEST_IDENTITY)

    expect(items[0].productType).toBe('tshirt')
    expect(items[0].productId).toBe('tshirt-1')
  })
})
