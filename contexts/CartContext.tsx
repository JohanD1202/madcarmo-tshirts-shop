'use client'

import { createContext, useCallback, useContext, useEffect, useMemo, useState, useSyncExternalStore } from 'react'
import type { CartItem, CartTotals } from '@/types/cart'
import type { AdminOrderItemCombo } from '@/types/database'
import { computeCartTotals, comboAvailabilityKey } from '@/lib/cart/cart_utils'
import { getVariantAvailabilityAction, getComboAvailabilityAction, getComboCompositionsAction } from '@/lib/actions/stock_availability_actions'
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
  // Composición (camisetas/gorras incluidas) de cada Combo distinto
  // presente en el carrito — resuelta UNA vez acá y compartida por el
  // drawer (CartItemRow) y el checkout (CheckoutSummaryItem/
  // OrderSummarySidebar), que muestran el mismo carrito a la vez: sin esto,
  // cada fila de combo disparaba su propia consulta repetida. undefined
  // = todavía sin resolver para ese comboId (recién agregado, o carga
  // inicial en curso); null = el combo ya no existe.
  comboCompositions: Map<string, AdminOrderItemCombo | null>
  // Fase 3 (camisetas) / Fase 4A (gorras) / Combos: vuelve a consultar
  // disponibilidad real para las variantes/combos que hay AHORA en el
  // carrito (los tres tipos a la vez, en dos llamadas en paralelo) y
  // recorta/retira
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
    // El variantId de una línea de combo es el propio combo.id (ver
    // types/cart.ts) — se deduplica porque un mismo combo puede tener
    // varias líneas en el carrito, una por talla elegida.
    const comboIds = Array.from(new Set(cartItems.filter((item) => item.productType === 'combo').map((item) => item.variantId)))

    if (tshirtVariantIds.length === 0 && capVariantIds.length === 0 && comboIds.length === 0) return

    const [rows, comboRows] = await Promise.all([
      getVariantAvailabilityAction(tshirtVariantIds, capVariantIds),
      getComboAvailabilityAction(comboIds),
    ])

    const availabilityByVariant = new Map(rows.map((row) => [row.variant_id, { available: row.available, isLowStock: row.is_low_stock }]))
    // Una fila con available=null (ningún componente del combo está
    // gestionado todavía en esa talla) se descarta acá — mismo criterio
    // "sin dato = no gestionada" que ya aplica a tshirt/cap cuando el
    // variantId simplemente está ausente del mapa (ver refreshItemsStock en
    // cart_utils.ts).
    const availabilityByComboSize = new Map(
      comboRows
        .filter((row): row is typeof row & { available: number } => row.available !== null)
        .map((row) => [comboAvailabilityKey(row.combo_id, row.size), { available: row.available, isLowStock: row.is_low_stock }])
    )

    refreshCartItemsStock(availabilityByVariant, availabilityByComboSize)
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

  const [comboCompositions, setComboCompositions] = useState<Map<string, AdminOrderItemCombo | null>>(new Map())

  // Resuelve la composición de cada Combo distinto del carrito UNA vez acá
  // (CartProvider está montado una sola vez en el layout raíz, ver
  // comentario de arriba) en vez de que cada CartItemRow/CheckoutSummaryItem
  // dispare su propia consulta — CartDrawer y /carrito (CheckoutSummaryStep +
  // OrderSummarySidebar) muestran el mismo carrito a la vez, así que sin
  // esto un mismo comboId podía resolverse 2-3 veces en paralelo. Solo pide
  // los ids que todavía no están en el mapa (nunca vuelve a pedir uno ya
  // resuelto, la composición de un Combo no cambia mientras sigue en el
  // carrito).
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
      addItem: addCartItem,
      setQuantity: setCartItemQuantity,
      removeItem: removeCartItemFromStore,
      clear: clearCartStore,
      refreshStock,
      comboCompositions,
    }),
    [items, isHydrated, refreshStock, comboCompositions]
  )

  return <CartContext.Provider value={value}>{children}</CartContext.Provider>
}

export function useCart(): CartContextValue {
  const context = useContext(CartContext)
  if (!context) throw new Error('useCart debe usarse dentro de un CartProvider')
  return context
}
