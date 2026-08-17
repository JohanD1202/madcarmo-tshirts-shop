import type { CartItem, CartTotals } from '@/types/cart'
import { FREE_SHIPPING_THRESHOLD } from '@/lib/cart/cart_constants'

function isSameLine(item: CartItem, productType: CartItem['productType'], productId: string, variantId: string): boolean {
  return item.productType === productType && item.productId === productId && item.variantId === variantId
}

function clampQuantity(quantity: number, stock: number): number {
  return Math.min(Math.max(Math.trunc(quantity), 0), stock)
}

export function addOrMergeItem(items: CartItem[], newItem: CartItem): CartItem[] {
  const index = items.findIndex((item) => isSameLine(item, newItem.productType, newItem.productId, newItem.variantId))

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
  quantity: number
): CartItem[] {
  return items
    .map((item) => {
      if (!isSameLine(item, productType, productId, variantId)) return item
      return { ...item, quantity: clampQuantity(quantity, item.stock) }
    })
    .filter((item) => item.quantity > 0)
}

export function removeCartItem(
  items: CartItem[],
  productType: CartItem['productType'],
  productId: string,
  variantId: string
): CartItem[] {
  return items.filter((item) => !isSameLine(item, productType, productId, variantId))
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
