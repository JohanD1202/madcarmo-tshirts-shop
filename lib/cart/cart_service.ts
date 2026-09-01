import { createAdminClient } from '@/lib/supabase/admin'
import {
  resolveCartWriteIdentity,
  resolveCartReadIdentity,
  resolveMergeIdentity,
  clearGuestToken,
  type CartIdentity,
} from '@/lib/cart/cart_server_identity'
import { enrichCartLines, type ServerCartLine } from '@/lib/cart/cart_enrichment'
import type { CartItem } from '@/types/cart'

// ============================================================
// Orquestación server-side del carrito (Fase 2) — SOLO servidor.
// ============================================================
// Fuente de verdad del carrito: public.carts / public.cart_items, vía las
// RPC SECURITY DEFINER de Fase 1 (cart_get / cart_add_item / …), invocadas
// con el cliente service_role (createAdminClient — NUNCA llega al navegador).
//
// La identidad (profile_id o guest_token_hash) SIEMPRE la resuelve el
// servidor: profile_id desde la sesión real (auth.getUser), guest_token_hash
// desde el sha256 de la cookie HttpOnly `mdc_gc` (ver cart_server_identity).
// El navegador nunca envía identidad; estas funciones solo reciben datos de
// línea (product_type, product_id, variant_id, size, quantity).
//
// Cada mutación devuelve el carrito ENRIQUECIDO ya confirmado por el
// servidor (ver cart_enrichment) — la UI reemplaza su estado con esto.

export type CartErrorCode =
  | 'CART_OPERATION_FAILED'
  | 'INVALID_GUEST_TOKEN'
  | 'INVALID_QUANTITY'
  | 'PRODUCT_UNAVAILABLE'

export class CartServiceError extends Error {
  constructor(
    public code: CartErrorCode,
    message?: string
  ) {
    super(message ?? code)
    this.name = 'CartServiceError'
  }
}

export type CartLineInput = {
  productType: 'tshirt' | 'cap' | 'combo'
  productId: string
  variantId: string
  size: string | null
}

function rowsToLines(data: unknown): ServerCartLine[] {
  const rows = (data as Record<string, unknown>[] | null) ?? []
  return rows
    .filter((r) => r.item_id != null)
    .map((r) => ({
      productType: r.product_type as ServerCartLine['productType'],
      productId: r.product_id as string,
      variantId: (r.variant_id as string | null) ?? null,
      size: (r.size as string | null) ?? null,
      quantity: r.quantity as number,
    }))
}

async function readEnrichedCart(identity: CartIdentity): Promise<CartItem[]> {
  const admin = createAdminClient()
  const { data, error } = await admin.rpc('cart_get', {
    p_profile_id: identity.profileId,
    p_guest_token_hash: identity.guestTokenHash,
  })
  if (error) throw new CartServiceError('CART_OPERATION_FAILED', error.message)
  return enrichCartLines(rowsToLines(data))
}

// ---------- Lectura ----------

// Carrito actual de la identidad (sesión o cookie mdc_gc). NUNCA crea la
// cookie ni un carrito: un visitante nuevo sin cookie recibe [].
export async function getServerCart(): Promise<CartItem[]> {
  const identity = await resolveCartReadIdentity()
  if (!identity) return []
  return readEnrichedCart(identity)
}

// ---------- Mutaciones ----------

export async function serverCartAddItem(
  input: CartLineInput & { quantity: number; maxQuantity: number | null }
): Promise<CartItem[]> {
  if (!Number.isInteger(input.quantity) || input.quantity < 1) {
    throw new CartServiceError('INVALID_QUANTITY')
  }
  const identity = await resolveCartWriteIdentity() // crea/rota la cookie mdc_gc si hace falta
  if (!identity) throw new CartServiceError('INVALID_GUEST_TOKEN')

  const admin = createAdminClient()
  const { error } = await admin.rpc('cart_add_item', {
    p_profile_id: identity.profileId,
    p_guest_token_hash: identity.guestTokenHash,
    p_product_type: input.productType,
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_size: input.size,
    p_quantity: input.quantity,
    p_max_quantity: input.maxQuantity,
  })
  if (error) {
    // cart_add_item lanza cuando la combinación producto/variante/talla es
    // incoherente, o ante un fallo real de la base.
    throw new CartServiceError('PRODUCT_UNAVAILABLE', error.message)
  }
  return readEnrichedCart(identity)
}

export async function serverCartSetQuantity(
  input: CartLineInput & { quantity: number; maxQuantity: number | null }
): Promise<CartItem[]> {
  const identity = await resolveCartWriteIdentity()
  if (!identity) throw new CartServiceError('INVALID_GUEST_TOKEN')

  const admin = createAdminClient()
  const { error } = await admin.rpc('cart_set_quantity', {
    p_profile_id: identity.profileId,
    p_guest_token_hash: identity.guestTokenHash,
    p_product_type: input.productType,
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_size: input.size,
    p_quantity: input.quantity,
    p_max_quantity: input.maxQuantity,
  })
  if (error) throw new CartServiceError('CART_OPERATION_FAILED', error.message)
  return readEnrichedCart(identity)
}

export async function serverCartRemoveItem(input: CartLineInput): Promise<CartItem[]> {
  const identity = await resolveCartWriteIdentity()
  if (!identity) throw new CartServiceError('INVALID_GUEST_TOKEN')

  const admin = createAdminClient()
  const { error } = await admin.rpc('cart_remove_item', {
    p_profile_id: identity.profileId,
    p_guest_token_hash: identity.guestTokenHash,
    p_product_type: input.productType,
    p_product_id: input.productId,
    p_variant_id: input.variantId,
    p_size: input.size,
  })
  if (error) throw new CartServiceError('CART_OPERATION_FAILED', error.message)
  return readEnrichedCart(identity)
}

export async function serverCartClear(): Promise<CartItem[]> {
  const identity = await resolveCartWriteIdentity()
  if (!identity) return [] // sin identidad no hay carrito que vaciar
  const admin = createAdminClient()
  const { error } = await admin.rpc('cart_clear', {
    p_profile_id: identity.profileId,
    p_guest_token_hash: identity.guestTokenHash,
  })
  if (error) throw new CartServiceError('CART_OPERATION_FAILED', error.message)
  return readEnrichedCart(identity)
}

// Merge invitado -> cuenta al iniciar sesión. Idempotente server-side (2ª
// llamada -> noop; el carrito de invitado queda status = merged). Tras un
// merge/noop exitoso borra la cookie mdc_gc y devuelve el carrito de la
// CUENTA ya enriquecido.
export async function serverCartMergeGuestIntoAccount(): Promise<CartItem[]> {
  const mergeIdentity = await resolveMergeIdentity() // requiere sesión + cookie mdc_gc

  if (mergeIdentity) {
    const admin = createAdminClient()
    const { error } = await admin.rpc('cart_merge_guest_into_account', {
      p_profile_id: mergeIdentity.profileId,
      p_guest_token_hash: mergeIdentity.guestTokenHash,
    })
    if (error) throw new CartServiceError('CART_OPERATION_FAILED', error.message)
    await clearGuestToken()
  }

  const accountIdentity = await resolveCartReadIdentity() // ya sin cookie de invitado -> la cuenta
  if (!accountIdentity) return []
  return readEnrichedCart(accountIdentity)
}
