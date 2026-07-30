import type { CartItem } from '@/types/cart'
import { CART_STORAGE_KEY } from './cart_constants'

function isValidCartItem(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null) return false
  const item = value as Record<string, unknown>

  return (
    typeof item.tshirtId === 'string' &&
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

// originalPrice/freeShipping son posteriores al esquema original del
// carrito: un carrito guardado en localStorage antes de ese cambio no los
// trae. Se rellenan con el equivalente "sin descuento" en vez de descartar
// el item, para no perder el carrito de un usuario que ya tenía productos
// agregados.
function normalizeCartItem(item: Record<string, unknown>): CartItem {
  return {
    ...item,
    originalPrice: typeof item.originalPrice === 'number' ? item.originalPrice : (item.price as number),
    freeShipping: typeof item.freeShipping === 'boolean' ? item.freeShipping : false,
  } as CartItem
}

export function loadCart(): CartItem[] {
  if (typeof window === 'undefined') return []

  try {
    const raw = window.localStorage.getItem(CART_STORAGE_KEY)
    if (!raw) return []

    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed.filter(isValidCartItem).map(normalizeCartItem)
  } catch {
    return []
  }
}

export function saveCart(items: CartItem[]): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(CART_STORAGE_KEY, JSON.stringify(items))
  } catch {
    // localStorage no disponible (modo privado, cuota excedida, etc). El carrito
    // sigue funcionando en memoria durante la sesión.
  }
}
