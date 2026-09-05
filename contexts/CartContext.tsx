'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { CartItem, CartTotals } from '@/types/cart'
import type { AdminOrderItemCombo } from '@/types/database'
import { computeCartTotals } from '@/lib/cart/cart_utils'
import { getComboCompositionsAction } from '@/lib/actions/stock_availability_actions'
import {
  initCartStore,
  subscribeCartStore,
  getCartItemsSnapshot,
  getServerCartItemsSnapshot,
  getCartHydratedSnapshot,
  getServerCartHydratedSnapshot,
  getCartStatusSnapshot,
  getServerCartStatusSnapshot,
  getCartErrorSnapshot,
  getServerCartErrorSnapshot,
  addCartItem,
  setCartItemQuantity,
  removeCartItemFromStore,
  clearCartStore,
  refreshCartFromServer,
  type CartStatus,
} from '@/lib/cart/cart_store'

type CartContextValue = {
  items: CartItem[]
  totals: CartTotals
  isHydrated: boolean
  // Fase 2: estado de la sincronización con el carrito server-side.
  // 'loading' durante la hidratación inicial; 'error' si el servidor no
  // respondió (la UI puede seguir usando lo último conocido). Los
  // consumidores actuales solo necesitan `isHydrated`; esto es aditivo.
  status: CartStatus
  error: string | null
  // options.track (default true): ver lib/cart/cart_store.ts -> addCartItem.
  // false SOLO para RecoverCartClient.tsx (reconstrucción de carrito
  // abandonado, no una acción nueva del comprador).
  addItem: (item: CartItem, options?: { track?: boolean }) => void
  setQuantity: (
    productType: CartItem['productType'],
    productId: string,
    variantId: string,
    size: CartItem['size'],
    quantity: number
  ) => void
  removeItem: (productType: CartItem['productType'], productId: string, variantId: string, size: CartItem['size']) => void
  clear: () => void
  // Composición (camisetas/gorras incluidas) de cada Combo distinto
  // presente en el carrito — resuelta UNA vez acá y compartida por el
  // drawer (CartItemRow) y el checkout (CheckoutSummaryItem/
  // OrderSummarySidebar). undefined = todavía sin resolver para ese
  // comboId; null = el combo ya no existe.
  comboCompositions: Map<string, AdminOrderItemCombo | null>
  // Fase 2: re-lee el carrito desde el servidor (el enriquecimiento ya
  // resuelve precio y stock actuales — reemplaza al viejo refresco de
  // disponibilidad local). Lo llama /carrito al montar, el drawer al
  // abrirse, y el checkout tras un fallo de reserva.
  refreshStock: () => Promise<void>
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: React.ReactNode }) {
  // Arranca el store del carrito DESPUÉS del montaje (no como side-effect de
  // módulo): así el primer hydrate()/emit() ocurre con este provider ya
  // montado y suscrito — sin el warning "state update on a component that
  // hasn't mounted yet". initCartStore es idempotente (Strict Mode).
  useEffect(() => {
    initCartStore()
  }, [])

  const items = useSyncExternalStore(subscribeCartStore, getCartItemsSnapshot, getServerCartItemsSnapshot)
  const isHydrated = useSyncExternalStore(
    subscribeCartStore,
    getCartHydratedSnapshot,
    getServerCartHydratedSnapshot
  )
  const status = useSyncExternalStore(subscribeCartStore, getCartStatusSnapshot, getServerCartStatusSnapshot)
  const error = useSyncExternalStore(subscribeCartStore, getCartErrorSnapshot, getServerCartErrorSnapshot)

  const refreshStock = useCallback(async () => {
    await refreshCartFromServer()
  }, [])

  const [comboCompositions, setComboCompositions] = useState<Map<string, AdminOrderItemCombo | null>>(new Map())

  // Resuelve la composición de cada Combo distinto del carrito UNA vez acá
  // (CartProvider está montado una sola vez en el layout raíz) en vez de
  // que cada CartItemRow/CheckoutSummaryItem dispare su propia consulta.
  // Solo pide los ids que todavía no están en el mapa.
  useEffect(() => {
    const comboIds = Array.from(new Set(items.filter((item) => item.productType === 'combo').map((item) => item.productId)))
    const missingIds = comboIds.filter((id) => !comboCompositions.has(id))
    if (missingIds.length === 0) return

    let cancelled = false
    getComboCompositionsAction(missingIds).then((rows) => {
      if (cancelled) return
      setComboCompositions((prev) => {
        const next = new Map(prev)
        for (const row of rows) next.set(row.comboId, row.composition)
        return next
      })
    })
    return () => {
      cancelled = true
    }
  }, [items, comboCompositions])

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      totals: computeCartTotals(items),
      isHydrated,
      status,
      error,
      addItem: addCartItem,
      setQuantity: setCartItemQuantity,
      removeItem: removeCartItemFromStore,
      clear: clearCartStore,
      refreshStock,
      comboCompositions,
    }),
    [items, isHydrated, status, error, refreshStock, comboCompositions]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart debe usarse dentro de un CartProvider')
  return context
}
