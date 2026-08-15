import type { Size } from './database'

export type CartItem = {
  tshirtId: string
  variantId: string
  name: string
  // Referencia MDC-xxxx del producto (ver tshirt.reference) — opcional
  // porque carritos guardados en localStorage antes de este campo no la
  // tienen; donde se muestra siempre se guarda tras comprobar que existe.
  reference?: string
  color: string
  size: Size
  // Precio final ya con descuento aplicado (el que efectivamente se cobra).
  price: number
  // Precio antes de descuento, capturado al agregar al carrito (misma
  // promoción vigente que ya calculó `price` — ver computeDiscountedPrice).
  // Igual a `price` cuando el producto no tenía descuento vigente.
  originalPrice: number
  // Si el producto tenía una promoción de envío gratis vigente al agregarlo.
  freeShipping: boolean
  image: string
  quantity: number
  stock: number
}

export type CartTotals = {
  itemCount: number
  // Suma de price * qty (ya con descuento aplicado).
  subtotal: number
  // Suma de originalPrice * qty, antes de descuento.
  originalSubtotal: number
  // originalSubtotal - subtotal.
  discount: number
  // % efectivo de descuento sobre originalSubtotal (0 si no hay descuento).
  discountPercent: number
  // true si algún item tiene una promoción de envío gratis vigente, O si
  // `subtotal` alcanza FREE_SHIPPING_THRESHOLD (ver computeCartTotals en
  // cart_utils.ts) — única fuente de verdad, no lo recalcules en otro lugar.
  freeShipping: boolean
  total: number
}
