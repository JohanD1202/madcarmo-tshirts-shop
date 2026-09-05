import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { CartItem } from '@/types/cart'

// El store (Fase 2) usa el SERVIDOR como fuente de verdad: hidrata desde
// cart_get(), y cada mutación es optimista + reconciliada con la Server
// Action. Acá se mockean las acciones y client_identity.

const h = vi.hoisted(() => ({
  cartGetAction: vi.fn(),
  cartAddItemAction: vi.fn(),
  cartSetQuantityAction: vi.fn(),
  cartRemoveItemAction: vi.fn(),
  cartClearAction: vi.fn(),
  cartMergeAction: vi.fn(),
  currentIdentity: 'guest',
  identityChangeListeners: [] as ((next: string, previous: string) => void)[],
  pushAddToCart: vi.fn(),
}))

vi.mock('@/lib/actions/cart_actions', () => ({
  cartGetAction: h.cartGetAction,
  cartAddItemAction: h.cartAddItemAction,
  cartSetQuantityAction: h.cartSetQuantityAction,
  cartRemoveItemAction: h.cartRemoveItemAction,
  cartClearAction: h.cartClearAction,
  cartMergeAction: h.cartMergeAction,
}))

// El evento add_to_cart en sí (payload/reset del dataLayer) ya está cubierto
// por ga4_dataclayer.test.ts — acá solo interesa CUÁNDO/CON QUÉ CANTIDAD se
// llama, así que se mockea entero.
vi.mock('@/lib/analytics/ga4_dataclayer', () => ({
  pushAddToCart: h.pushAddToCart,
  cartItemToGa4Item: (item: CartItem, quantityOverride?: number) => ({
    item_id: item.reference ?? item.productId,
    item_name: item.name,
    item_category: item.productType,
    price: item.price,
    quantity: quantityOverride ?? item.quantity,
  }),
}))

vi.mock('@/lib/auth/client_identity', () => ({
  GUEST_IDENTITY: 'guest',
  getCurrentIdentity: () => h.currentIdentity,
  isIdentityResolved: () => true,
  onIdentityResolved: (fn: () => void) => {
    fn()
    return () => {}
  },
  onIdentityChange: (fn: (next: string, previous: string) => void) => {
    h.identityChangeListeners.push(fn)
    return () => {}
  },
}))

function item(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productType: 'tshirt',
    productId: 'p1',
    variantId: 'v1',
    name: 'Camiseta',
    color: 'Negro',
    size: 'M',
    price: 1000,
    originalPrice: 1000,
    freeShipping: false,
    image: '/x.png',
    quantity: 1,
    stock: 10,
    ...overrides,
  }
}

let store: typeof import('./cart_store')

async function flush() {
  // deja drenar la cadena de promesas del store (varias mutaciones
  // serializadas encadenan varios microtasks cada una)
  for (let i = 0; i < 12; i++) await Promise.resolve()
  await new Promise((r) => setTimeout(r, 0))
  for (let i = 0; i < 12; i++) await Promise.resolve()
}

beforeEach(async () => {
  vi.clearAllMocks()
  h.identityChangeListeners.length = 0
  h.currentIdentity = 'guest'
  vi.stubGlobal('window', {})
  h.cartGetAction.mockResolvedValue({ ok: true, items: [] })
  h.cartAddItemAction.mockResolvedValue({ ok: true, items: [item({ quantity: 1 })] })
  h.cartSetQuantityAction.mockResolvedValue({ ok: true, items: [] })
  h.cartRemoveItemAction.mockResolvedValue({ ok: true, items: [] })
  h.cartClearAction.mockResolvedValue({ ok: true, items: [] })
  h.cartMergeAction.mockResolvedValue({ ok: true, items: [] })
  vi.resetModules()
  store = await import('./cart_store')
  // El store ya no arranca solo al importarse (ver initCartStore): lo
  // dispara CartProvider desde un useEffect. Acá se llama explícito para
  // reproducir ese montaje.
  store.initCartStore()
  await flush()
})

describe('cart_store — hidratación', () => {
  it('hidrata desde cart_get al cargar', async () => {
    expect(h.cartGetAction).toHaveBeenCalled()
    expect(store.getCartHydratedSnapshot()).toBe(true)
    expect(store.getCartStatusSnapshot()).toBe('ready')
  })

  it('status "error" si cart_get falla', async () => {
    vi.resetModules()
    h.cartGetAction.mockResolvedValueOnce({ ok: false, error: 'CART_OPERATION_FAILED', items: null })
    const s = await import('./cart_store')
    s.initCartStore()
    await flush()
    expect(s.getCartStatusSnapshot()).toBe('error')
    expect(s.getCartErrorSnapshot()).toBeTruthy()
  })

  it('identidad autenticada al cargar: hidrata vía cartMergeAction (cubre OAuth con recarga completa)', async () => {
    vi.resetModules()
    h.cartGetAction.mockClear()
    h.cartMergeAction.mockClear()
    h.currentIdentity = 'user-1'
    h.cartMergeAction.mockResolvedValue({ ok: true, items: [item({ quantity: 4 })] })
    const s = await import('./cart_store')
    s.initCartStore()
    await flush()
    expect(h.cartMergeAction).toHaveBeenCalledTimes(1)
    expect(h.cartGetAction).not.toHaveBeenCalled()
    expect(s.getCartItemsSnapshot()[0].quantity).toBe(4)
  })
})

describe('cart_store — mutaciones optimistas + reconciliación', () => {
  it('addCartItem: actualiza en memoria de inmediato y luego reconcilia con el servidor', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: true, items: [item({ quantity: 5 })] })

    store.addCartItem(item({ quantity: 1 }))
    // optimista: visible YA, sin esperar
    expect(store.getCartItemsSnapshot()).toHaveLength(1)
    expect(store.getCartItemsSnapshot()[0].quantity).toBe(1)

    await flush()
    // reconciliado con el servidor
    expect(h.cartAddItemAction).toHaveBeenCalledWith(
      expect.objectContaining({ productType: 'tshirt', productId: 'p1', variantId: 'v1', size: 'M', quantity: 1, maxQuantity: 10 })
    )
    expect(store.getCartItemsSnapshot()[0].quantity).toBe(5)
  })

  it('si la acción devuelve ok:false con items, revierte al carrito real del servidor', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: false, error: 'PRODUCT_UNAVAILABLE', items: [] })

    store.addCartItem(item())
    expect(store.getCartItemsSnapshot()).toHaveLength(1) // optimista

    await flush()
    expect(store.getCartItemsSnapshot()).toHaveLength(0) // revertido a la verdad del servidor
    expect(store.getCartErrorSnapshot()).toBeTruthy()
  })

  it('doble fallo (ok:false SIN items): re-hidrata desde el servidor para converger (rollback)', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: false, error: 'CART_OPERATION_FAILED', items: null })
    h.cartGetAction.mockResolvedValue({ ok: true, items: [] }) // el servidor no tiene esa línea

    store.addCartItem(item())
    expect(store.getCartItemsSnapshot()).toHaveLength(1) // optimista

    await flush()
    expect(h.cartGetAction).toHaveBeenCalled() // re-hidratación
    expect(store.getCartItemsSnapshot()).toHaveLength(0) // optimista revertido
  })

  it('mutaciones concurrentes se serializan: el último resultado del servidor gana', async () => {
    h.cartAddItemAction
      .mockResolvedValueOnce({ ok: true, items: [item({ quantity: 1 })] })
      .mockResolvedValueOnce({ ok: true, items: [item({ quantity: 2 })] })

    store.addCartItem(item())
    store.addCartItem(item())
    await flush()

    expect(h.cartAddItemAction).toHaveBeenCalledTimes(2)
    expect(store.getCartItemsSnapshot()[0].quantity).toBe(2)
  })

  it('setCartItemQuantity a 0 encola la cantidad resuelta 0 (línea eliminada localmente)', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: true, items: [item({ quantity: 1 })] })
    store.addCartItem(item())
    await flush()

    store.setCartItemQuantity('tshirt', 'p1', 'v1', 'M', 0)
    await flush()
    expect(h.cartSetQuantityAction).toHaveBeenCalledWith(
      expect.objectContaining({ productId: 'p1', variantId: 'v1', quantity: 0 })
    )
  })

  it('clearCartStore vacía optimistamente y llama cartClearAction', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: true, items: [item()] })
    store.addCartItem(item())
    await flush()

    store.clearCartStore()
    expect(store.getCartItemsSnapshot()).toHaveLength(0)
    await flush()
    expect(h.cartClearAction).toHaveBeenCalledTimes(1)
  })
})

describe('cart_store — evento add_to_cart (medición GA4)', () => {
  it('éxito del servidor: dispara add_to_cart con la cantidad SOLICITADA (nada la clampeó)', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: true, items: [item({ quantity: 1 })] })

    store.addCartItem(item({ quantity: 1 }))
    expect(h.pushAddToCart).not.toHaveBeenCalled() // NUNCA en el optimista

    await flush()
    expect(h.pushAddToCart).toHaveBeenCalledTimes(1)
    expect(h.pushAddToCart).toHaveBeenCalledWith(expect.objectContaining({ quantity: 1 }))
  })

  it('el servidor RECHAZA la operación (ok:false): NUNCA dispara add_to_cart', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: false, error: 'PRODUCT_UNAVAILABLE', items: [] })

    store.addCartItem(item())
    await flush()

    expect(h.pushAddToCart).not.toHaveBeenCalled()
  })

  it('el servidor CLAMPEA la cantidad por stock (piden +3, confirman +2): GA4 recibe quantity 2, nunca 3', async () => {
    // Ya había 1 unidad de esta línea en el carrito confirmado por el
    // servidor antes de este segundo addCartItem.
    h.cartAddItemAction.mockResolvedValueOnce({ ok: true, items: [item({ quantity: 1 })] })
    store.addCartItem(item({ quantity: 1 }))
    await flush()
    h.pushAddToCart.mockClear()

    // Se piden +3 más (total deseado 4), pero el servidor solo confirma
    // hasta 3 (stock real de la variante).
    h.cartAddItemAction.mockResolvedValueOnce({ ok: true, items: [item({ quantity: 3 })] })
    store.addCartItem(item({ quantity: 3 }))
    await flush()

    expect(h.pushAddToCart).toHaveBeenCalledTimes(1)
    expect(h.pushAddToCart).toHaveBeenCalledWith(expect.objectContaining({ quantity: 2 }))
  })

  it('options: { track: false } (recovery de carrito abandonado): nunca dispara add_to_cart, aunque el servidor confirme', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: true, items: [item({ quantity: 1 })] })

    store.addCartItem(item(), { track: false })
    await flush()

    expect(h.pushAddToCart).not.toHaveBeenCalled()
    // El resto del comportamiento (optimista + reconciliación) no cambia.
    expect(h.cartAddItemAction).toHaveBeenCalledTimes(1)
    expect(store.getCartItemsSnapshot()[0].quantity).toBe(1)
  })

  it('doble fallo (ok:false sin items / rollback): tampoco dispara add_to_cart', async () => {
    h.cartAddItemAction.mockResolvedValue({ ok: false, error: 'CART_OPERATION_FAILED', items: null })
    h.cartGetAction.mockResolvedValue({ ok: true, items: [] })

    store.addCartItem(item())
    await flush()

    expect(h.pushAddToCart).not.toHaveBeenCalled()
  })
})

describe('cart_store — transiciones de identidad', () => {
  it('login (guest -> user): dispara el merge server-side', async () => {
    h.cartMergeAction.mockResolvedValue({ ok: true, items: [item({ quantity: 9 })] })

    h.identityChangeListeners.forEach((fn) => fn('user-1', 'guest'))
    await flush()

    expect(h.cartMergeAction).toHaveBeenCalledTimes(1)
    expect(store.getCartItemsSnapshot()[0].quantity).toBe(9)
  })

  it('logout (-> guest): re-hidrata desde el servidor con la nueva identidad', async () => {
    h.cartGetAction.mockClear()
    h.cartGetAction.mockResolvedValue({ ok: true, items: [] })

    h.identityChangeListeners.forEach((fn) => fn('guest', 'user-1'))
    await flush()

    expect(h.cartGetAction).toHaveBeenCalled()
    expect(store.getCartItemsSnapshot()).toHaveLength(0)
  })
})
