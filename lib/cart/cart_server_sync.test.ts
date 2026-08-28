import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { CartItem } from '@/types/cart'

// Las Server Actions se importan dinámicamente dentro de flush(); vi.hoisted
// mantiene las referencias vivas para el factory de vi.mock (que corre al
// resolverse ese import dinámico).
const { addAction, setAction, removeAction, clearAction, mergeAction } = vi.hoisted(() => ({
  addAction: vi.fn(),
  setAction: vi.fn(),
  removeAction: vi.fn(),
  clearAction: vi.fn(),
  mergeAction: vi.fn(),
}))

vi.mock('@/lib/actions/cart_actions', () => ({
  cartSyncAddItemAction: addAction,
  cartSyncSetQuantityAction: setAction,
  cartSyncRemoveItemAction: removeAction,
  cartSyncClearAction: clearAction,
  cartMergeGuestIntoAccountAction: mergeAction,
  cartGetAction: vi.fn(),
}))

import {
  queueCartAdd,
  queueCartSetQuantity,
  queueCartRemove,
  queueCartClear,
  setCartSyncEnabled,
  flushCartSyncNow,
  syncMergeGuestIntoAccount,
  __resetCartSyncForTests,
} from './cart_server_sync'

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

beforeEach(() => {
  vi.useFakeTimers()
  vi.stubGlobal('window', {})
  __resetCartSyncForTests()
  for (const fn of [addAction, setAction, removeAction, clearAction, mergeAction]) {
    fn.mockReset().mockResolvedValue({ ok: true })
  }
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('cart_server_sync — doble escritura best-effort', () => {
  it('no llama a ninguna acción antes del debounce, y luego una vez', async () => {
    queueCartAdd(item())
    expect(addAction).not.toHaveBeenCalled()

    await vi.advanceTimersByTimeAsync(400)
    expect(addAction).toHaveBeenCalledTimes(1)
  })

  it('coalesce: "add" consecutivos de la misma línea se suman en una sola llamada', async () => {
    queueCartAdd(item({ quantity: 1 }))
    queueCartAdd(item({ quantity: 1 }))
    queueCartAdd(item({ quantity: 1 }))

    await vi.advanceTimersByTimeAsync(400)

    expect(addAction).toHaveBeenCalledTimes(1)
    expect(addAction).toHaveBeenCalledWith(expect.objectContaining({ quantity: 3, maxQuantity: 10 }))
  })

  it('coalesce: solo el último "set" de una línea sobrevive a la ráfaga', async () => {
    queueCartSetQuantity('tshirt', 'p1', 'v1', 'M', 2)
    queueCartSetQuantity('tshirt', 'p1', 'v1', 'M', 3)
    queueCartSetQuantity('tshirt', 'p1', 'v1', 'M', 5)

    await vi.advanceTimersByTimeAsync(400)

    expect(setAction).toHaveBeenCalledTimes(1)
    expect(setAction).toHaveBeenCalledWith(expect.objectContaining({ quantity: 5 }))
  })

  it('"remove" descarta el "set" pendiente de la misma línea', async () => {
    queueCartSetQuantity('tshirt', 'p1', 'v1', 'M', 4)
    queueCartRemove('tshirt', 'p1', 'v1', 'M')

    await vi.advanceTimersByTimeAsync(400)

    expect(setAction).not.toHaveBeenCalled()
    expect(removeAction).toHaveBeenCalledTimes(1)
  })

  it('"clear" descarta todo lo pendiente', async () => {
    queueCartAdd(item())
    queueCartAdd(item({ size: 'L' }))
    queueCartClear()

    await vi.advanceTimersByTimeAsync(400)

    expect(addAction).not.toHaveBeenCalled()
    expect(clearAction).toHaveBeenCalledTimes(1)
  })

  it('un fallo de una RPC no lanza ni detiene el resto de la tanda', async () => {
    addAction.mockRejectedValueOnce(new Error('boom'))
    queueCartAdd(item())
    queueCartRemove('tshirt', 'p9', 'v9', 'S')

    await expect(vi.advanceTimersByTimeAsync(400)).resolves.not.toThrow()
    expect(removeAction).toHaveBeenCalledTimes(1)
  })

  it('setCartSyncEnabled(false) desactiva la sincronización', async () => {
    setCartSyncEnabled(false)
    queueCartAdd(item())

    await vi.advanceTimersByTimeAsync(400)
    expect(addAction).not.toHaveBeenCalled()

    setCartSyncEnabled(true)
  })

  it('flushCartSyncNow envía de inmediato sin esperar el debounce', async () => {
    queueCartAdd(item())
    await flushCartSyncNow()
    expect(addAction).toHaveBeenCalledTimes(1)
  })

  it('syncMergeGuestIntoAccount hace el merge PRIMERO y vacía lo pendiente DESPUÉS', async () => {
    queueCartAdd(item())
    await syncMergeGuestIntoAccount()

    expect(mergeAction).toHaveBeenCalledTimes(1)
    expect(addAction).toHaveBeenCalledTimes(1)
    // El merge sube el carrito de invitado; recién luego se aplican las
    // mutaciones pendientes (que ahora resuelven como cuenta autenticada).
    expect(mergeAction.mock.invocationCallOrder[0]).toBeLessThan(addAction.mock.invocationCallOrder[0])
  })

  it('si el merge falla, las ops pendientes se vacían igual', async () => {
    mergeAction.mockRejectedValueOnce(new Error('merge boom'))
    queueCartAdd(item())

    await expect(syncMergeGuestIntoAccount()).resolves.not.toThrow()
    expect(addAction).toHaveBeenCalledTimes(1)
  })

  it('es un no-op fuera del navegador (sin window)', async () => {
    vi.stubGlobal('window', undefined)
    queueCartAdd(item())

    await vi.advanceTimersByTimeAsync(400)
    expect(addAction).not.toHaveBeenCalled()
  })
})
