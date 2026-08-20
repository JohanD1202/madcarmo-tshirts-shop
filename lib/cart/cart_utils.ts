import type { CartItem, CartTotals } from '@/types/cart'
import { FREE_SHIPPING_THRESHOLD } from '@/lib/cart/cart_constants'

// `size` desambigua líneas de Combo: como un Combo no tiene tabla de
// variantes, todas sus tallas comparten el mismo variantId (= combo.id, ver
// types/cart.ts), así que sin comparar también `size` dos tallas distintas
// del mismo Combo se tratarían como la misma línea. Para tshirt/cap es un
// no-op: su variantId ya determina la talla unívocamente, así que agregar
// esta comparación no cambia ningún comportamiento existente.
function isSameLine(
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

// Disponibilidad real de una variante de camiseta gestionada (Fase 3, ver
// lib/services/stock_availability_service.ts) — nunca el umbral crudo,
// solo el número ya derivado y la bandera ya evaluada server-side.
export type CartItemAvailability = { available: number; isLowStock: boolean }

// Aplica disponibilidad recién consultada a las líneas del carrito: solo
// toca líneas de camiseta o gorra (`productType === 'tshirt' | 'cap'`,
// los dos tipos con inventario real — ver Fase 3/4A) cuyo variantId
// aparece en el mapa — un variantId ausente significa "no gestionada"
// (Fase 1) o "es un combo" (sin inventario real, ver Fase 1 sección 24;
// combo usa otro espacio de ids: combo.id), y en todos esos casos la
// línea se deja intacta con su `stock` actual (DEFAULT_VARIANT_STOCK,
// mismo comportamiento de siempre). Reutiliza clampQuantity — si el nuevo
// `available` es menor que la cantidad ya elegida, se recorta
// automáticamente (nunca hacia arriba); si queda en 0, la línea se retira
// del carrito, igual criterio que ya usa updateItemQuantity.
export function refreshItemsStock(items: CartItem[], availabilityByVariant: Map<string, CartItemAvailability>): CartItem[] {
  return items
    .map((item) => {
      if (item.productType !== 'tshirt' && item.productType !== 'cap') return item

      const availability = availabilityByVariant.get(item.variantId)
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
