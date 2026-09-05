import type { CartItem, CartTotals } from '@/types/cart'
import { FREE_SHIPPING_THRESHOLD } from '@/lib/cart/cart_constants'

// `size` desambigua líneas de Combo: como un Combo no tiene tabla de
// variantes, todas sus tallas comparten el mismo variantId (= combo.id, ver
// types/cart.ts), así que sin comparar también `size` dos tallas distintas
// del mismo Combo se tratarían como la misma línea. Para tshirt/cap es un
// no-op: su variantId ya determina la talla unívocamente, así que agregar
// esta comparación no cambia ningún comportamiento existente.
// Exportada (Fase de medición GA4): lib/cart/cart_store.ts la reutiliza tal
// cual para encontrar, dentro del carrito confirmado por el servidor, la
// misma línea que se acaba de agregar — así puede calcular cuánta cantidad
// fue REALMENTE confirmada (para el evento add_to_cart) sin reimplementar
// este criterio de comparación por su cuenta.
export function isSameLine(
  item: CartItem,
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size']
): boolean {
  return (
    item.productType === productType &&
    item.productId === productId &&
    item.variantId === variantId &&
    item.size === size
  )
}

function clampQuantity(quantity: number, stock: number): number {
  return Math.min(Math.max(Math.trunc(quantity), 0), stock)
}

// Disponibilidad real de una variante de camiseta/gorra gestionada (Fase 3,
// ver lib/services/stock_availability_service.ts) o de una talla de Combo
// (get_combo_availability) — nunca el umbral crudo, solo el número ya
// derivado y la bandera ya evaluada server-side. `available` nunca es null
// acá: una fila con available=null (Combo con ningún componente gestionado
// todavía) se descarta ANTES de construir el mapa, ver comboAvailabilityKey
// más abajo — mismo criterio "sin dato = no gestionada" que ya aplica a
// tshirt/cap cuando el variantId está ausente del mapa.
export type CartItemAvailability = { available: number; isLowStock: boolean }

// Clave compuesta para el mapa de disponibilidad de líneas de Combo: a
// diferencia de tshirt/cap (variantId ya identifica una variante real de
// forma unívoca), un Combo no tiene tabla de variantes propia — su
// variantId es el propio combo.id, compartido por todas sus tallas (ver
// types/cart.ts) — así que hace falta combinar combo.id + talla para saber
// a qué línea del carrito corresponde cada disponibilidad. Exportada para
// que CartContext.tsx arme el mapa con exactamente el mismo formato de
// clave.
export function comboAvailabilityKey(comboId: string, size: string): string {
  return `${comboId}::${size}`
}

// Aplica disponibilidad recién consultada a las líneas del carrito.
// - Camiseta/gorra (`productType === 'tshirt' | 'cap'`, inventario real vía
//   Fase 3/4A): busca por `variantId` en `availabilityByVariant` — ausente
//   = no gestionada (Fase 1), la línea se deja intacta.
// - Combo: busca por `comboAvailabilityKey(variantId, size)` en
//   `availabilityByComboSize` (el `variantId` de una línea de combo es el
//   propio combo.id) — ausente = ninguno de sus componentes está
//   gestionado todavía (o el llamador no pidió refrescar combos), la línea
//   se deja intacta con su `stock` actual (DEFAULT_VARIANT_STOCK, mismo
//   comportamiento de siempre).
// En ambos casos reutiliza clampQuantity — si el nuevo `available` es menor
// que la cantidad ya elegida, se recorta automáticamente (nunca hacia
// arriba); si queda en 0, la línea se retira del carrito, igual criterio
// que ya usa updateItemQuantity.
export function refreshItemsStock(
  items: CartItem[],
  availabilityByVariant: Map<string, CartItemAvailability>,
  availabilityByComboSize: Map<string, CartItemAvailability> = new Map()
): CartItem[] {
  return items
    .map((item) => {
      const availability =
        item.productType === 'combo'
          ? availabilityByComboSize.get(comboAvailabilityKey(item.variantId, item.size))
          : item.productType === 'tshirt' || item.productType === 'cap'
            ? availabilityByVariant.get(item.variantId)
            : undefined

      if (!availability) return item

      return {
        ...item,
        stock: availability.available,
        lowStock: availability.isLowStock,
        quantity: clampQuantity(item.quantity, availability.available),
      }
    })
    .filter((item) => item.quantity > 0)
}

// Al iniciar sesión, el carrito de invitado (lo que se agregó sin cuenta)
// se fusiona con el carrito ya guardado de la cuenta — nunca se descarta
// uno a favor del otro (ver lib/cart/cart_store.ts). Reutiliza
// addOrMergeItem línea por línea, así que una línea repetida entre ambos
// carritos suma cantidades (con el mismo clampQuantity de siempre) en vez
// de duplicarse.
export function mergeCartsOnLogin(guestItems: CartItem[], accountItems: CartItem[]): CartItem[] {
  return guestItems.reduce((merged, guestItem) => addOrMergeItem(merged, guestItem), accountItems)
}

export function addOrMergeItem(items: CartItem[], newItem: CartItem): CartItem[] {
  const index = items.findIndex((item) =>
    isSameLine(item, newItem.productType, newItem.productId, newItem.variantId, newItem.size)
  )

  // Un producto/variante realmente nuevo va PRIMERO (no al final) — el
  // último agregado debe verse de inmediato sin scrollear, tanto en el
  // drawer como en /carrito (ambos leen el mismo array vía useCart(), así
  // que este único cambio cubre los dos). Una línea que YA existía
  // conserva su posición (no "salta" al tope) — solo se le suma cantidad.
  if (index === -1) {
    return [{ ...newItem, quantity: clampQuantity(newItem.quantity, newItem.stock) }, ...items]
  }

  return items.map((item, i) => {
    if (i !== index) return item
    return { ...item, quantity: clampQuantity(item.quantity + newItem.quantity, item.stock) }
  })
}

export function updateItemQuantity(
  items: CartItem[],
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size'],
  quantity: number
): CartItem[] {
  return items
    .map((item) => {
      if (!isSameLine(item, productType, productId, variantId, size)) return item
      return { ...item, quantity: clampQuantity(quantity, item.stock) }
    })
    .filter((item) => item.quantity > 0)
}

export function removeCartItem(
  items: CartItem[],
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size']
): CartItem[] {
  return items.filter((item) => !isSameLine(item, productType, productId, variantId, size))
}

export function computeCartTotals(items: CartItem[]): CartTotals {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const originalSubtotal = items.reduce((sum, item) => sum + item.originalPrice * item.quantity, 0)
  const discount = originalSubtotal - subtotal
  const discountPercent = discount > 0 && originalSubtotal > 0 ? Math.round((discount / originalSubtotal) * 100) : 0
  // Envío gratis por dos vías independientes, cualquiera activa el
  // beneficio: (a) algún item trae una promoción de envío gratis vigente, o
  // (b) el valor actual de los productos (subtotal, ya con descuentos de
  // producto aplicados — no originalSubtotal) alcanza FREE_SHIPPING_THRESHOLD.
  // Se recalcula desde cero en cada llamada (nunca se guarda como flag
  // persistido en el carrito), así que baja automáticamente si el subtotal
  // cae por debajo del umbral tras quitar/reducir items.
  const freeShipping = items.some((item) => item.freeShipping) || subtotal >= FREE_SHIPPING_THRESHOLD

  return { itemCount, subtotal, originalSubtotal, discount, discountPercent, freeShipping, total: subtotal }
}
