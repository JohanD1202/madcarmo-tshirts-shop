'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useSyncExternalStore } from 'react'
import type { CartItem, CartTotals } from '@/types/cart'
import { computeCartTotals } from '@/lib/cart/cart_utils'
import { getVariantAvailabilityAction } from '@/lib/actions/stock_availability_actions'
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
  refreshCartItemsStock,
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
  // Fase 3 (camisetas) / Fase 4A (gorras): vuelve a consultar
  // disponibilidad real para las variantes que hay AHORA en el carrito
  // (de ambos tipos a la vez, en una sola llamada) y recorta/retira
  // líneas cuyo stock cambió desde que se agregaron — nunca reserva nada
  // (eso sigue ocurriendo exclusivamente en prepare_wompi_payment, ver
  // PaymentMethodStep.tsx), solo corrige lo que el cliente ve. Expuesto
  // para que el checkout pueda llamarlo explícitamente tras un fallo de
  // reserva (sección 5 de la especificación de Fase 3), además del
  // refresco automático al montar.
  refreshStock: () => Promise<void>
}

const CartContext = createContext<CartContextValue | null>(null)

export function CartProvider({ children }: { children: React.ReactNode }) {
  const items = useSyncExternalStore(subscribeCartStore, getCartItemsSnapshot, getServerCartItemsSnapshot)
  const isHydrated = useSyncExternalStore(
    subscribeCartStore,
    getCartHydratedSnapshot,
    getServerCartHydratedSnapshot
  )

  const refreshStock = useCallback(async () => {
    const cartItems = getCartItemsSnapshot()
    const tshirtVariantIds = cartItems.filter((item) => item.productType === 'tshirt').map((item) => item.variantId)
    const capVariantIds = cartItems.filter((item) => item.productType === 'cap').map((item) => item.variantId)

    if (tshirtVariantIds.length === 0 && capVariantIds.length === 0) return

    const rows = await getVariantAvailabilityAction(tshirtVariantIds, capVariantIds)
    const availabilityByVariant = new Map(rows.map((row) => [row.variant_id, { available: row.available, isLowStock: row.is_low_stock }]))
    refreshCartItemsStock(availabilityByVariant)
  }, [])

  // Refresco automático una vez por carga de la app (drawer, /carrito y el
  // checkout comparten este mismo CartProvider montado en el layout raíz,
  // así que este único efecto los cubre a los tres) — no se repite en cada
  // mutación del carrito para no disparar una petición por cada +/-.
  useEffect(() => {
    if (!isHydrated) return
    refreshStock()
    // eslint-disable-next-line react-hooks/exhaustive-deps -- solo debe correr una vez, cuando el carrito termina de hidratarse desde localStorage.
  }, [isHydrated])

  const value = useMemo<CartContextValue>(
    () => ({
      items,
      totals: computeCartTotals(items),
      isHydrated,
      addItem: addCartItem,
      setQuantity: setCartItemQuantity,
      removeItem: removeCartItemFromStore,
      clear: clearCartStore,
      refreshStock,
    }),
    [items, isHydrated, refreshStock]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart debe usarse dentro de un CartProvider')
  return context
}
