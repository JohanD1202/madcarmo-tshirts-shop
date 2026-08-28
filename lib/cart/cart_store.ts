import type { CartItem } from '@/types/cart'
import { loadCart, saveCart } from './cart_storage'
import { addOrMergeItem, removeCartItem, updateItemQuantity, refreshItemsStock, mergeCartsOnLogin, type CartItemAvailability } from './cart_utils'
import { cartStorageKey } from './cart_constants'
import { GUEST_IDENTITY, getCurrentIdentity, isIdentityResolved, onIdentityResolved, onIdentityChange } from '@/lib/auth/client_identity'
// Fase 1: doble escritura best-effort al servidor. NO cambia la fuente de
// verdad (sigue siendo localStorage/sessionStorage) — solo refleja cada
// mutación en public.carts/cart_items de forma asíncrona y tolerante a
// fallos. Ver lib/cart/cart_server_sync.ts y docs/cart-server-migration.md.
import {
  queueCartAdd,
  queueCartSetQuantity,
  queueCartRemove,
  queueCartClear,
  syncMergeGuestIntoAccount,
} from './cart_server_sync'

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
      // Fase 1: espejo server-side del mismo merge (idempotente; borra la
      // cookie de invitado al terminar). Coexiste con el merge local de
      // arriba, que sigue siendo el que efectivamente ve el usuario.
      void syncMergeGuestIntoAccount()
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
  queueCartAdd(item)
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
  // Refleja el RESULTADO local (ya clampeado; 0 = línea eliminada), no la
  // cantidad pedida — así el espejo server-side coincide con lo que ve el
  // usuario.
  const line = items.find(
    (i) => i.productType === productType && i.productId === productId && i.variantId === variantId && i.size === size
  )
  queueCartSetQuantity(productType, productId, variantId, size, line ? line.quantity : 0)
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
  queueCartRemove(productType, productId, variantId, size)
}

// Vacía el carrito completo tras crear un pedido exitosamente — a
// diferencia de removeCartItemFromStore (uno a la vez), reemplaza todo el
// arreglo en una sola actualización.
export function clearCartStore(): void {
  items = []
  saveCart(getCurrentIdentity(), items)
  emit()
  queueCartClear()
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
  // Fase 1: NO se refleja al servidor. Esto es una reconciliación de stock
  // del cliente (corre en cada carga de la app), no una acción del usuario
  // sobre su carrito; y el servidor no es autoridad de stock en esta fase.
  // El espejo server-side de una línea recortada/retirada por stock queda
  // pendiente hasta la próxima mutación real de esa línea. Ver
  // docs/cart-server-migration.md.
}
