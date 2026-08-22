import type { CartItem } from '@/types/cart'
import { loadCart, saveCart } from './cart_storage'
import { addOrMergeItem, removeCartItem, updateItemQuantity, refreshItemsStock, type CartItemAvailability } from './cart_utils'
import { CART_STORAGE_KEY } from './cart_constants'

type Listener = () => void

const EMPTY_ITEMS: CartItem[] = []

let items: CartItem[] = []
let hydrated = false
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
  items = loadCart()
  hydrated = true

  window.addEventListener('storage', (event) => {
    if (event.key !== CART_STORAGE_KEY) return
    items = loadCart()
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
  saveCart(items)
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
  saveCart(items)
  emit()
}

export function removeCartItemFromStore(
  productType: CartItem['productType'],
  productId: string,
  variantId: string,
  size: CartItem['size']
): void {
  items = removeCartItem(items, productType, productId, variantId, size)
  saveCart(items)
  emit()
}

// Vacía el carrito completo tras crear un pedido exitosamente — a
// diferencia de removeCartItemFromStore (uno a la vez), reemplaza todo el
// arreglo en una sola actualización.
export function clearCartStore(): void {
  items = []
  saveCart(items)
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
  saveCart(items)
  emit()
}
