import type { CartItem, CartTotals } from '@/types/cart'

function isSameLine(item: CartItem, tshirtId: string, variantId: string): boolean {
  return item.tshirtId === tshirtId && item.variantId === variantId
}

function clampQuantity(quantity: number, stock: number): number {
  return Math.min(Math.max(Math.trunc(quantity), 0), stock)
}

export function addOrMergeItem(items: CartItem[], newItem: CartItem): CartItem[] {
  const index = items.findIndex((item) => isSameLine(item, newItem.tshirtId, newItem.variantId))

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
  tshirtId: string,
  variantId: string,
  quantity: number
): CartItem[] {
  return items
    .map((item) => {
      if (!isSameLine(item, tshirtId, variantId)) return item
      return { ...item, quantity: clampQuantity(quantity, item.stock) }
    })
    .filter((item) => item.quantity > 0)
}

export function removeCartItem(items: CartItem[], tshirtId: string, variantId: string): CartItem[] {
  return items.filter((item) => !isSameLine(item, tshirtId, variantId))
}

export function computeCartTotals(items: CartItem[]): CartTotals {
  const itemCount = items.reduce((sum, item) => sum + item.quantity, 0)
  const subtotal = items.reduce((sum, item) => sum + item.price * item.quantity, 0)
  const originalSubtotal = items.reduce((sum, item) => sum + item.originalPrice * item.quantity, 0)
  const discount = originalSubtotal - subtotal
  const discountPercent = discount > 0 && originalSubtotal > 0 ? Math.round((discount / originalSubtotal) * 100) : 0
  const freeShipping = items.some((item) => item.freeShipping)

  return { itemCount, subtotal, originalSubtotal, discount, discountPercent, freeShipping, total: subtotal }
}
