import type { CartItem } from '@/types/cart'
import { cartStorageKey } from './cart_constants'

function isValidCartItem(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>

  // productId es el campo vigente; tshirtId es el nombre legacy (todo
  // carrito era de camisetas antes de que Gorras se sumara al checkout —
  // ver types/cart.ts) que puede seguir en localStorage de una sesión
  // anterior al despliegue de este cambio. Se acepta cualquiera de los dos
  // acá; normalizeCartItem es quien resuelve el legacy a la forma vigente.
  const hasProductId = typeof item.productId === 'string' || typeof item.tshirtId === 'string'

  return (
    hasProductId &&
    typeof item.variantId === 'string' &&
    typeof item.name === 'string' &&
    typeof item.color === 'string' &&
    typeof item.size === 'string' &&
    typeof item.price === 'number' &&
    typeof item.image === 'string' &&
    typeof item.quantity === 'number' &&
    typeof item.stock === 'number'
  )
}

// originalPrice/freeShipping/productType son posteriores al esquema
// original del carrito: un carrito guardado en localStorage antes de esos
// cambios no los trae. Se rellenan con un equivalente seguro (en vez de
// descartar el item) para no perder el carrito de un usuario que ya tenía
// productos agregados — todo item legacy sin productType era, por
// definición, una camiseta (Gorras no existía en el checkout antes de
// este cambio), y su `tshirtId` legacy pasa a ser `productId`.
function normalizeCartItem(item: Record<string, unknown>): CartItem {
  return {
    ...item,
    productType: item.productType === 'cap' ? 'cap' : 'tshirt',
    productId: typeof item.productId === 'string' ? item.productId : (item.tshirtId as string),
    originalPrice: typeof item.originalPrice === 'number' ? item.originalPrice : (item.price as number),
    freeShipping: typeof item.freeShipping === 'boolean' ? item.freeShipping : false,
  } as CartItem
}

export function loadCart(identity: string): CartItem[] {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(cartStorageKey(identity))
    if (!raw) return []

    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed.filter(isValidCartItem).map(normalizeCartItem)
  } catch {
    return []
  }
}

export function saveCart(identity: string, items: CartItem[]): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(cartStorageKey(identity), JSON.stringify(items))
  } catch {
    // localStorage no disponible (modo privado, cuota excedida, etc). El carrito
    // sigue funcionando en memoria durante la sesión.
  }
}
