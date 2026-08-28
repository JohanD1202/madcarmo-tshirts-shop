'use server'

import { createAdminClient } from '@/lib/supabase/admin'
import {
  resolveCartWriteIdentity,
  resolveCartReadIdentity,
  resolveMergeIdentity,
  clearGuestToken,
} from '@/lib/cart/cart_server_identity'
import type { CartItem } from '@/types/cart'

// ============================================================
// Puente cliente -> servidor del carrito (Fase 1: doble escritura).
// ============================================================
// lib/cart/cart_server_sync.ts (cliente) llama estas Server Actions de
// forma ASÍNCRONA y best-effort tras cada mutación local. La fuente de
// verdad de la aplicación sigue siendo localStorage/sessionStorage — si
// cualquiera de estas acciones falla, el carrito local no se altera.
//
// Ninguna acción LANZA: todas devuelven { ok } (mismo criterio que
// startWompiPaymentAction — un Server Action que lanza cruza el límite
// servidor/cliente de forma menos predecible). Los errores se registran
// server-side con console.error, el patrón de logging ya usado en el resto
// de lib/actions/*.
//
// La identidad (profile_id o guest_token_hash) SIEMPRE la resuelve el
// servidor (sesión real + cookie HttpOnly, ver cart_server_identity.ts).
// El navegador nunca la envía: estas acciones solo reciben datos de línea.

type LineKey = {
  productType: CartItem['productType']
  productId: string
  variantId: string | null
  size: string | null
}

export type CartSyncResult = { ok: boolean }

export type CartSyncAddInput = LineKey & {
  quantity: number
  // Tope de disponibilidad que YA calculó el cliente (CartItem.stock).
  // null = sin tope. El servidor no resuelve stock por su cuenta en Fase 1.
  maxQuantity: number | null
}

export type CartSyncSetQuantityInput = LineKey & {
  quantity: number
  maxQuantity: number | null
}

export type ServerCartLine = {
  itemId: string
  productType: string
  productId: string
  variantId: string | null
  size: string | null
  quantity: number
  addedAt: string
  updatedAt: string
}

export async function cartSyncAddItemAction(input: CartSyncAddInput): Promise<CartSyncResult> {
  try {
    const identity = await resolveCartWriteIdentity()
    if (!identity) return { ok: false }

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
      console.error('[cart-sync] cart_add_item falló', error)
      return { ok: false }
    }
    return { ok: true }
  } catch (err) {
    console.error('[cart-sync] cartSyncAddItemAction', err)
    return { ok: false }
  }
}

export async function cartSyncSetQuantityAction(input: CartSyncSetQuantityInput): Promise<CartSyncResult> {
  try {
    const identity = await resolveCartWriteIdentity()
    if (!identity) return { ok: false }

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

    if (error) {
      console.error('[cart-sync] cart_set_quantity falló', error)
      return { ok: false }
    }
    return { ok: true }
  } catch (err) {
    console.error('[cart-sync] cartSyncSetQuantityAction', err)
    return { ok: false }
  }
}

export async function cartSyncRemoveItemAction(input: LineKey): Promise<CartSyncResult> {
  try {
    const identity = await resolveCartWriteIdentity()
    if (!identity) return { ok: false }

    const admin = createAdminClient()
    const { error } = await admin.rpc('cart_remove_item', {
      p_profile_id: identity.profileId,
      p_guest_token_hash: identity.guestTokenHash,
      p_product_type: input.productType,
      p_product_id: input.productId,
      p_variant_id: input.variantId,
      p_size: input.size,
    })

    if (error) {
      console.error('[cart-sync] cart_remove_item falló', error)
      return { ok: false }
    }
    return { ok: true }
  } catch (err) {
    console.error('[cart-sync] cartSyncRemoveItemAction', err)
    return { ok: false }
  }
}

export async function cartSyncClearAction(): Promise<CartSyncResult> {
  try {
    const identity = await resolveCartWriteIdentity()
    if (!identity) return { ok: false }

    const admin = createAdminClient()
    const { error } = await admin.rpc('cart_clear', {
      p_profile_id: identity.profileId,
      p_guest_token_hash: identity.guestTokenHash,
    })

    if (error) {
      console.error('[cart-sync] cart_clear falló', error)
      return { ok: false }
    }
    return { ok: true }
  } catch (err) {
    console.error('[cart-sync] cartSyncClearAction', err)
    return { ok: false }
  }
}

// Se llama al detectar la transición invitado -> autenticado (ver
// cart_store.ts). Idempotente server-side (segunda llamada -> 'noop'); tras
// un merge exitoso se borra la cookie de invitado para que las siguientes
// mutaciones apunten al carrito de la cuenta. Devuelve ok:true también
// cuando no hay nada que fusionar (sin cookie de invitado).
export async function cartMergeGuestIntoAccountAction(): Promise<CartSyncResult & { status?: string }> {
  try {
    const identity = await resolveMergeIdentity()
    if (!identity) return { ok: true }

    const admin = createAdminClient()
    const { data, error } = await admin
      .rpc('cart_merge_guest_into_account', {
        p_profile_id: identity.profileId,
        p_guest_token_hash: identity.guestTokenHash,
      })
      .single()

    if (error) {
      console.error('[cart-sync] cart_merge_guest_into_account falló', error)
      return { ok: false }
    }

    await clearGuestToken()
    return { ok: true, status: (data as { status?: string } | null)?.status }
  } catch (err) {
    console.error('[cart-sync] cartMergeGuestIntoAccountAction', err)
    return { ok: false }
  }
}

// Expuesta para Fase 2 / diagnóstico. En Fase 1 la aplicación NO hidrata el
// carrito desde el servidor (localStorage/sessionStorage sigue siendo la
// fuente de verdad) — esta acción no se llama desde la UI.
export async function cartGetAction(): Promise<{ ok: boolean; items: ServerCartLine[] }> {
  try {
    const identity = await resolveCartReadIdentity()
    if (!identity) return { ok: true, items: [] }

    const admin = createAdminClient()
    const { data, error } = await admin.rpc('cart_get', {
      p_profile_id: identity.profileId,
      p_guest_token_hash: identity.guestTokenHash,
    })

    if (error) {
      console.error('[cart-sync] cart_get falló', error)
      return { ok: false, items: [] }
    }

    const rows = (data as Record<string, unknown>[] | null) ?? []
    return {
      ok: true,
      items: rows
        .filter((r) => r.item_id != null)
        .map((r) => ({
          itemId: r.item_id as string,
          productType: r.product_type as string,
          productId: r.product_id as string,
          variantId: (r.variant_id as string | null) ?? null,
          size: (r.size as string | null) ?? null,
          quantity: r.quantity as number,
          addedAt: r.added_at as string,
          updatedAt: r.updated_at as string,
        })),
    }
  } catch (err) {
    console.error('[cart-sync] cartGetAction', err)
    return { ok: false, items: [] }
  }
}
