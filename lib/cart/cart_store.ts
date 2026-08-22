import type { CartItem } from '@/types/cart'
import { loadCart, saveCart } from './cart_storage'
import { addOrMergeItem, removeCartItem, updateItemQuantity, refreshItemsStock, mergeCartsOnLogin, type CartItemAvailability } from './cart_utils'
import { cartStorageKey } from './cart_constants'
import { GUEST_IDENTITY, getCurrentIdentity, isIdentityResolved, onIdentityResolved, onIdentityChange } from '@/lib/auth/client_identity'

type Listener = () => void

const EMPTY_ITEMS: CartItem[] = []

let items: CartItem[] = []
let hydrated = false
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

function hydrate(): void {
  items = loadCart(getCurrentIdentity())
  hydrated = true
}

if (typeof window !== 'undefined') {
  if (isIdentityResolved()) {
    hydrate()
  } else {
    onIdentityResolved(() => {
      hydrate()
      emit()
    })
  }

  onIdentityChange((next, previous) => {
    if (previous === GUEST_IDENTITY && next !== GUEST_IDENTITY) {
      // Login: el carrito de invitado se fusiona con el de la cuenta (nunca
      // se descarta lo que la persona ya venía agregando) y el bucket de
      // invitado se limpia para que la próxima sesión de invitado en este
      // navegador arranque vacía, no con lo que ya se adoptó acá.
      items = mergeCartsOnLogin(loadCart(GUEST_IDENTITY), loadCart(next))
      saveCart(next, items)
      saveCart(GUEST_IDENTITY, [])
    } else if (next === GUEST_IDENTITY) {
      // Logout: el carrito de la cuenta ya está guardado (cada mutación lo
      // persiste) — acá solo cambia lo que se MUESTRA, nunca se borra nada
      // de la cuenta. El bucket de invitado arranca vacío porque el login
      // anterior ya lo limpió al fusionarlo.
      items = loadCart(GUEST_IDENTITY)
    } else {
      items = loadCart(next)
    }
    emit()
  })

  window.addEventListener('storage', (event) => {
    if (event.key !== cartStorageKey(getCurrentIdentity())) return
    items = loadCart(getCurrentIdentity())
    emit()
  })
}

export function subscribeCartStore(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getCartItemsSnapshot(): CartItem[] {
  return items
}

export function getServerCartItemsSnapshot(): CartItem[] {
  return EMPTY_ITEMS
}

export function getCartHydratedSnapshot(): boolean {
  return hydrated
}

export function getServerCartHydratedSnapshot(): boolean {
  return false
}

export function addCartItem(item: CartItem): void {
  items = addOrMergeItem(items, item)
  saveCart(getCurrentIdentity(), items)
  emit()
}

export function setCartItemQuantity(
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size'],
  quantity: number
): void {
  items = updateItemQuantity(items, productType, productId, variantId, size, quantity)
  saveCart(getCurrentIdentity(), items)
  emit()
}

export function removeCartItemFromStore(
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size']
): void {
  items = removeCartItem(items, productType, productId, variantId, size)
  saveCart(getCurrentIdentity(), items)
  emit()
}

// Vacía el carrito completo tras crear un pedido exitosamente — a
// diferencia de removeCartItemFromStore (uno a la vez), reemplaza todo el
// arreglo en una sola actualización.
export function clearCartStore(): void {
  items = []
  saveCart(getCurrentIdentity(), items)
  emit()
}

// Fase 3 (tshirt/cap) / Combos: aplica disponibilidad real recién
// consultada (ver refreshItemsStock en cart_utils.ts) — llamado por
// CartContext al montar y tras un fallo de reserva en el checkout.
// `availabilityByComboSize` es opcional (default vacío) para no romper
// ningún otro llamador que solo tenga disponibilidad de tshirt/cap a mano.
// No-op silencioso si el carrito quedó vacío tras recortar/retirar líneas
// sin stock (mismo comportamiento que removeCartItemFromStore).
export function refreshCartItemsStock(
  availabilityByVariant: Map<string, CartItemAvailability>,
  availabilityByComboSize?: Map<string, CartItemAvailability>
): void {
  items = refreshItemsStock(items, availabilityByVariant, availabilityByComboSize)
  saveCart(getCurrentIdentity(), items)
  emit()
}
