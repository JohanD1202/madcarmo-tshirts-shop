import type { CartItem } from '@/types/cart'
import { cartStorageKey } from './cart_constants'
import { GUEST_IDENTITY } from '@/lib/auth/client_identity'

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
//
// BUG corregido acá: la versión anterior solo reconocía 'cap' como valor
// válido de productType y forzaba cualquier otra cosa a 'tshirt' —
// incluido 'combo', que SÍ es un productType real y vigente (ver
// types/cart.ts). Como loadCart/normalizeCartItem corre en cada
// hidratación del carrito (recarga de página, pestaña nueva), un Combo ya
// agregado perdía su productType real al primer reload: quedaba como
// 'tshirt', y CartItemRow.tsx entonces armaba el link de "Ver detalle"
// contra /producto/{slug} en vez de /combos/{slug} — un 404, porque ese
// slug no existe en la tabla tshirt. Ahora se preservan 'cap' y 'combo'
// tal cual vengan; solo lo que no sea ninguno de los tres tipos conocidos
// (carritos legacy sin el campo) cae al default 'tshirt'.
function normalizeCartItem(item: Record<string, unknown>): CartItem {
  return {
    ...item,
    productType: item.productType === 'cap' || item.productType === 'combo' ? item.productType : 'tshirt',
    productId: typeof item.productId === 'string' ? item.productId : (item.tshirtId as string),
    originalPrice: typeof item.originalPrice === 'number' ? item.originalPrice : (item.price as number),
    freeShipping: typeof item.freeShipping === 'boolean' ? item.freeShipping : false,
  } as CartItem
}

// Invitado (sin sesión): sessionStorage — cada pestaña arranca con su
// propio carrito vacío, igual que ya hace el borrador de checkout de
// invitado (ver checkout_storage.ts). Autenticado: localStorage bajo la
// clave de esa cuenta, sin cambios respecto a como ya funcionaba (persiste
// entre pestañas/sesiones, aislado por cuenta — ver cart_store.ts).
function storageFor(identity: string): Storage | null {
  if (typeof window === 'undefined') return null
  return identity === GUEST_IDENTITY ? window.sessionStorage : window.localStorage
}

export function loadCart(identity: string): CartItem[] {
  const storage = storageFor(identity)
  if (!storage) return []

  try {
    const raw = storage.getItem(cartStorageKey(identity))
    if (!raw) return []

    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []

    return parsed.filter(isValidCartItem).map(normalizeCartItem)
  } catch {
    return []
  }
}

export function saveCart(identity: string, items: CartItem[]): void {
  const storage = storageFor(identity)
  if (!storage) return

  try {
    storage.setItem(cartStorageKey(identity), JSON.stringify(items))
  } catch {
    // localStorage/sessionStorage no disponible (modo privado, cuota
    // excedida, etc). El carrito sigue funcionando en memoria durante la
    // sesión.
  }
}
