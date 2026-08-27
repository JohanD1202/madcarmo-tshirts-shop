import { randomBytes, createHash } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import type { CartItem } from '@/types/cart'
import type { WompiCheckoutPayload, WompiCheckoutPayloadItem } from '@/types/database'

// checkout_recovery_tokens tiene RLS deny-all (ver
// 20260924000000_checkout_recovery_and_mailerlite_ecommerce.sql): solo el
// service_role la lee/escribe -> createAdminClient() exclusivamente.
//
// Mismo patrón de secreto que newsletter_confirmation_service.ts: 256 bits
// de entropía, se guarda solo el sha256; el token en claro únicamente viaja
// en la URL del correo de MailerLite (/carrito/recuperar/<token>).

// 72 h: cómodo para que el cliente vuelva sin prisa, y corto frente a la
// vida útil de un enlace de baja del newsletter. La invalidación real es la
// expiración (o revoked_at, para matar un enlace a mano).
export const RECOVERY_TOKEN_TTL_HOURS = 72

function generateToken(): string {
  return randomBytes(32).toString('base64url')
}

export function hashRecoveryToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

// Crea un token para el snapshot de un payment_attempt abandonado y
// devuelve el token EN CLARO (para armar la URL). Nunca invalida tokens
// previos del mismo intento.
export async function createRecoveryToken(
  paymentAttemptId: string,
  ttlHours: number = RECOVERY_TOKEN_TTL_HOURS
): Promise<{ token: string; tokenId: string }> {
  const admin = createAdminClient()
  const token = generateToken()
  const expiresAt = new Date(Date.now() + ttlHours * 3_600_000).toISOString()

  const { data, error } = await admin
    .from('checkout_recovery_tokens')
    .insert({
      token_hash: hashRecoveryToken(token),
      payment_attempt_id: paymentAttemptId,
      expires_at: expiresAt,
    })
    .select('id')
    .single()

  if (error || !data) throw new AppError('No se pudo generar el enlace de recuperación', error?.code)

  return { token, tokenId: data.id }
}

export type RecoveryTokenResult =
  | { status: 'valid'; paymentAttemptId: string; payload: WompiCheckoutPayload }
  | { status: 'invalid' | 'expired' | 'revoked' }

// Valida + consume (marca used_at la primera vez) vía la RPC
// SECURITY DEFINER. NO crea ningún pedido.
export async function consumeRecoveryToken(rawToken: string): Promise<RecoveryTokenResult> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .rpc('consume_checkout_recovery_token', { p_token_hash: hashRecoveryToken(rawToken) })
    .single()

  if (error || !data) throw new AppError('No se pudo validar el enlace de recuperación', error?.code)

  const row = data as { status: string; payment_attempt_id: string | null; checkout_payload: WompiCheckoutPayload | null }

  if (row.status !== 'valid' || !row.payment_attempt_id || !row.checkout_payload) {
    return { status: (row.status as 'invalid' | 'expired' | 'revoked') ?? 'invalid' }
  }

  return { status: 'valid', paymentAttemptId: row.payment_attempt_id, payload: row.checkout_payload }
}

const PRODUCT_TABLE: Record<WompiCheckoutPayloadItem['product_type'], 'tshirt' | 'cap' | 'combo'> = {
  tshirt: 'tshirt',
  cap: 'cap',
  combo: 'combo',
}

// Ruta pública del detalle según el tipo de producto (ver app/): tshirt ->
// /producto/<slug>, cap -> /gorras/<slug>, combo -> /combos/<slug>.
export const PRODUCT_URL_SEGMENT: Record<WompiCheckoutPayloadItem['product_type'], string> = {
  tshirt: 'producto',
  cap: 'gorras',
  combo: 'combos',
}

// Devuelve un mapa "<tabla>:<product_id>" -> slug para los productos que
// TODAVÍA existen. Los que no aparecen fueron eliminados. Una consulta por
// tabla como máximo.
export async function getProductSlugMap(
  items: { product_type: WompiCheckoutPayloadItem['product_type']; product_id: string }[]
): Promise<Map<string, string>> {
  const idsByType: Record<'tshirt' | 'cap' | 'combo', Set<string>> = {
    tshirt: new Set(),
    cap: new Set(),
    combo: new Set(),
  }
  for (const item of items) {
    const table = PRODUCT_TABLE[item.product_type]
    if (table) idsByType[table].add(item.product_id)
  }

  const admin = createAdminClient()
  const slugById = new Map<string, string>()

  await Promise.all(
    (['tshirt', 'cap', 'combo'] as const).map(async (table) => {
      const ids = [...idsByType[table]]
      if (ids.length === 0) return
      const { data, error } = await admin.from(table).select('id, slug').in('id', ids)
      if (error) throw new AppError(`No se pudieron validar los productos (${table})`, error.code)
      for (const row of data ?? []) slugById.set(`${table}:${row.id}`, row.slug as string)
    })
  )

  return slugById
}

export type RecoveredCart = {
  // Items válidos, listos para reconstruir el carrito en el navegador.
  items: CartItem[]
  // Productos del snapshot que ya no existen (para avisar al cliente).
  removedNames: string[]
  totals: {
    subtotal: number
    discount: number
    shippingCost: number
    total: number
  }
}

// Convierte el snapshot preciado en items de carrito, descartando líneas
// cuyo producto ya no existe. NO revalida stock ni precio acá: el precio se
// vuelve a resolver de forma autoritativa en prepare_wompi_payment y el
// stock lo corrige CartProvider.refreshStock() al montar /carrito (misma
// fuente de verdad que ya usa el checkout). El correo pudo mostrar el
// precio del momento del abandono; el cobro real siempre se recalcula.
export async function buildRecoveredCart(payload: WompiCheckoutPayload): Promise<RecoveredCart> {
  const snapshotItems = Array.isArray(payload.items) ? payload.items : []
  const slugById = await getProductSlugMap(snapshotItems)

  const items: CartItem[] = []
  const removedNames: string[] = []

  for (const raw of snapshotItems) {
    const table = PRODUCT_TABLE[raw.product_type]
    const slug = table ? slugById.get(`${table}:${raw.product_id}`) : undefined

    if (!slug) {
      removedNames.push(raw.product_name)
      continue
    }

    items.push({
      productType: raw.product_type,
      productId: raw.product_id,
      variantId: raw.variant_id,
      name: raw.product_name,
      ...(raw.product_reference ? { reference: raw.product_reference } : {}),
      slug,
      color: raw.color,
      size: raw.size,
      price: raw.unit_price,
      originalPrice: raw.unit_price,
      freeShipping: false,
      image: raw.image_url,
      quantity: raw.quantity,
      // Valor de arranque; CartProvider.refreshStock() lo corrige en /carrito.
      stock: DEFAULT_VARIANT_STOCK,
    })
  }

  return {
    items,
    removedNames,
    totals: {
      subtotal: payload.subtotal ?? 0,
      discount: (payload.discount ?? 0) + (payload.discount_code_amount ?? 0),
      shippingCost: payload.shipping_cost ?? 0,
      total: payload.total ?? 0,
    },
  }
}
