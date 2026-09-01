'use server'

import {
  getServerCart,
  serverCartAddItem,
  serverCartSetQuantity,
  serverCartRemoveItem,
  serverCartClear,
  serverCartMergeGuestIntoAccount,
  CartServiceError,
  type CartErrorCode,
  type CartLineInput,
} from '@/lib/cart/cart_service'
import type { CartItem } from '@/types/cart'

// ============================================================
// Puente cliente -> servidor del carrito (Fase 2).
// ============================================================
// La fuente de verdad es el carrito server-side (Supabase). El navegador
// llama estas Server Actions para TODA mutación; el estado local se
// reemplaza con el carrito confirmado que devuelven.
//
// Ninguna acción LANZA hacia el cliente: todas devuelven { ok, items }.
// En error se intenta devolver el carrito real del servidor (items) para
// que la UI pueda revertir una actualización optimista. Los detalles
// técnicos del error quedan en logs server-side (console.error).

export type CartActionResult =
  | { ok: true; items: CartItem[] }
  | { ok: false; error: CartErrorCode; items: CartItem[] | null }

function codeOf(err: unknown): CartErrorCode {
  return err instanceof CartServiceError ? err.code : 'CART_OPERATION_FAILED'
}

async function reconcileItems(): Promise<CartItem[] | null> {
  try {
    return await getServerCart()
  } catch {
    return null
  }
}

export async function cartGetAction(): Promise<CartActionResult> {
  try {
    return { ok: true, items: await getServerCart() }
  } catch (err) {
    console.error('[cart] cartGetAction', err)
    return { ok: false, error: codeOf(err), items: null }
  }
}

export async function cartAddItemAction(
  input: CartLineInput & { quantity: number; maxQuantity: number | null }
): Promise<CartActionResult> {
  try {
    return { ok: true, items: await serverCartAddItem(input) }
  } catch (err) {
    console.error('[cart] cartAddItemAction', err)
    return { ok: false, error: codeOf(err), items: await reconcileItems() }
  }
}

export async function cartSetQuantityAction(
  input: CartLineInput & { quantity: number; maxQuantity: number | null }
): Promise<CartActionResult> {
  try {
    return { ok: true, items: await serverCartSetQuantity(input) }
  } catch (err) {
    console.error('[cart] cartSetQuantityAction', err)
    return { ok: false, error: codeOf(err), items: await reconcileItems() }
  }
}

export async function cartRemoveItemAction(input: CartLineInput): Promise<CartActionResult> {
  try {
    return { ok: true, items: await serverCartRemoveItem(input) }
  } catch (err) {
    console.error('[cart] cartRemoveItemAction', err)
    return { ok: false, error: codeOf(err), items: await reconcileItems() }
  }
}

export async function cartClearAction(): Promise<CartActionResult> {
  try {
    return { ok: true, items: await serverCartClear() }
  } catch (err) {
    console.error('[cart] cartClearAction', err)
    return { ok: false, error: codeOf(err), items: await reconcileItems() }
  }
}

// Transición invitado -> autenticado (ver cart_store.ts). Idempotente.
export async function cartMergeAction(): Promise<CartActionResult> {
  try {
    return { ok: true, items: await serverCartMergeGuestIntoAccount() }
  } catch (err) {
    console.error('[cart] cartMergeAction', err)
    return { ok: false, error: codeOf(err), items: await reconcileItems() }
  }
}
