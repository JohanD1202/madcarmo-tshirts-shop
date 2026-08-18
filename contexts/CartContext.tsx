'use client'

import { createContext, useContext, useMemo, useSyncExternalStore } from 'react'
import type { CartItem, CartTotals } from '@/types/cart'
import { computeCartTotals } from '@/lib/cart/cart_utils'
import {
  subscribeCartStore,
  getCartItemsSnapshot,
  getServerCartItemsSnapshot,
  getCartHydratedSnapshot,
  getServerCartHydratedSnapshot,
  addCartItem,
  setCartItemQuantity,
  removeCartItemFromStore,
  clearCartStore,
} from '@/lib/cart/cart_store'

type CartContextValue = {
  items: CartItem[]
  totals: CartTotals
  isHydrated: boolean
  addItem: (item: CartItem) => void
  setQuantity: (
    productType: CartItem['productType'],
    productId: string,
    variantId: string,
    size: CartItem['size'],
    quantity: number
  ) => void
  removeItem: (productType: CartItem['productType'], productId: string, variantId: string, size: CartItem['size']) => void
  clear: () => void
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: React.ReactNode }) {
  const items = useSyncExternalStore(subscribeCartStore, getCartItemsSnapshot, getServerCartItemsSnapshot)
  const isHydrated = useSyncExternalStore(
    subscribeCartStore,
    getCartHydratedSnapshot,
    getServerCartHydratedSnapshot
  )

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      totals: computeCartTotals(items),
      isHydrated,
      addItem: addCartItem,
      setQuantity: setCartItemQuantity,
      removeItem: removeCartItemFromStore,
      clear: clearCartStore,
    }),
    [items, isHydrated]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart debe usarse dentro de un CartProvider')
  return context
}
