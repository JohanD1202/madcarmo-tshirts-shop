import { createAdminClient } from '@/lib/supabase/admin'
import { ABANDONED_CART_STALE_AFTER_HOURS } from '@/lib/constants/abandoned_cart'
import { createRecoveryToken, getProductSlugMap, PRODUCT_URL_SEGMENT } from '@/lib/services/checkout_recovery_service'
import {
  createEcommerceProduct,
  createPendingEcommerceOrder,
  setEcommerceCartCheckoutUrl,
  upsertEcommerceSubscriber,
  type MailerLiteOrderItemInput,
} from '@/lib/mailerlite/ecommerce_client'
import type { WompiCheckoutPayload, WompiCheckoutPayloadItem } from '@/types/database'

// Orquesta el envío de carritos abandonados a la MailerLite E-commerce API.
// La ÚNICA definición de "carrito abandonado" vive en la RPC
// list_abandoned_cart_attempts_for_mailerlite (misma que admin_list_customers)
// — este servicio no la reinterpreta: consume su salida. La idempotencia la
// da mailerlite_abandoned_cart_events (sent_at poblado = no reenviar).
//
// SOLO SERVIDOR. Único caller: app/api/cron/abandoned-carts/route.ts.

const MAILERLITE_MAX_ATTEMPTS = 5

function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
}

type AbandonedRow = {
  payment_attempt_id: string
  checkout_payload: WompiCheckoutPayload
  updated_at: string
}

export type ProcessResult = {
  processed: number
  sent: number
  skipped: number
  failed: number
}

// Resuelve el ecommerce_product_id de MailerLite para un producto de
// Madcarmo, creándolo (Products API) solo la primera vez y cacheando el
// mapeo en mailerlite_ecommerce_products (sync PEREZOSA).
async function resolveMailerLiteProductId(
  admin: ReturnType<typeof createAdminClient>,
  item: WompiCheckoutPayloadItem,
  productUrl: string
): Promise<string> {
  const { data: existing } = await admin
    .from('mailerlite_ecommerce_products')
    .select('mailerlite_product_id')
    .eq('product_type', item.product_type)
    .eq('product_id', item.product_id)
    .maybeSingle()

  if (existing?.mailerlite_product_id) return existing.mailerlite_product_id

  const mailerliteProductId = await createEcommerceProduct({
    name: item.product_name,
    price: item.unit_price,
    url: productUrl,
    image: item.image_url,
  })

  const { error } = await admin.from('mailerlite_ecommerce_products').insert({
    product_type: item.product_type,
    product_id: item.product_id,
    mailerlite_product_id: mailerliteProductId,
  })

  // Carrera (otro barrido lo insertó primero): re-lee el ganador.
  if (error) {
    const { data: raced } = await admin
      .from('mailerlite_ecommerce_products')
      .select('mailerlite_product_id')
      .eq('product_type', item.product_type)
      .eq('product_id', item.product_id)
      .maybeSingle()
    if (raced?.mailerlite_product_id) return raced.mailerlite_product_id
  }

  return mailerliteProductId
}

// "Color · Talla" (o solo la talla para combos, que no tienen color).
function variantLabel(item: WompiCheckoutPayloadItem): string {
  const parts = [item.color, item.size].map((p) => (p ?? '').toString().trim()).filter(Boolean)
  return parts.join(' · ')
}

async function sendOne(row: AbandonedRow): Promise<'sent' | 'skipped' | 'failed'> {
  const admin = createAdminClient()
  const payload = row.checkout_payload
  const email = (payload?.customer_email ?? '').trim().toLowerCase()
  const items = Array.isArray(payload?.items) ? payload.items : []

  // Contador de intentos ANTES de tocar MailerLite: un fallo (o un crash)
  // igual cuenta, y tras MAILERLITE_MAX_ATTEMPTS la RPC deja de devolver
  // este carrito. (La RPC ya excluye lo que tenga sent_at; el check acá es
  // defensivo ante una carrera entre dos barridos.)
  const { data: eventRow } = await admin
    .from('mailerlite_abandoned_cart_events')
    .select('attempts, sent_at')
    .eq('payment_attempt_id', row.payment_attempt_id)
    .maybeSingle()

  if (eventRow?.sent_at) return 'skipped'
  if ((eventRow?.attempts ?? 0) >= MAILERLITE_MAX_ATTEMPTS) return 'skipped'

  await admin
    .from('mailerlite_abandoned_cart_events')
    .upsert(
      { payment_attempt_id: row.payment_attempt_id, attempts: (eventRow?.attempts ?? 0) + 1 },
      { onConflict: 'payment_attempt_id' }
    )

  if (!email || items.length === 0) {
    await admin
      .from('mailerlite_abandoned_cart_events')
      .update({ last_error: 'Snapshot sin email o sin items' })
      .eq('payment_attempt_id', row.payment_attempt_id)
    return 'failed'
  }

  try {
    // 1. name / phone del suscriptor -> {$name} en la plantilla. No fatal.
    try {
      await upsertEcommerceSubscriber(email, { name: payload.customer_name, phone: payload.customer_phone })
    } catch (err) {
      console.error('[abandoned-cart] no se pudieron sincronizar name/phone del suscriptor:', err)
    }

    // 2. URLs públicas de producto (slug vigente) para la sync de productos.
    const slugMap = await getProductSlugMap(items)
    const productUrlFor = (item: WompiCheckoutPayloadItem): string => {
      const slug = slugMap.get(`${item.product_type}:${item.product_id}`)
      return slug ? `${siteUrl()}/${PRODUCT_URL_SEGMENT[item.product_type]}/${slug}` : siteUrl()
    }

    // 3. ecommerce_product_id por línea (creación perezosa en MailerLite).
    const orderItems: MailerLiteOrderItemInput[] = []
    for (const item of items) {
      const ecommerceProductId = await resolveMailerLiteProductId(admin, item, productUrlFor(item))
      orderItems.push({
        ecommerce_product_id: ecommerceProductId,
        variant: variantLabel(item),
        quantity: item.quantity,
        price: item.unit_price,
      })
    }

    // 4. Token + URL de recuperación (destino del botón "FINALIZAR PEDIDO").
    const { token, tokenId } = await createRecoveryToken(row.payment_attempt_id)
    const recoveryUrl = `${siteUrl()}/carrito/recuperar/${token}`

    // 5. Order `pending` -> dispara la automatización "Carrito abandonado".
    const total = payload.total ?? 0
    const { orderId, cartId } = await createPendingEcommerceOrder({
      email,
      items: orderItems,
      totalPrice: total,
    })

    // 6. checkout_url del carrito = enlace de recuperación. No fatal: sin
    //    esto la automatización igual sale, solo cambia el destino del botón.
    if (cartId) {
      try {
        await setEcommerceCartCheckoutUrl(cartId, recoveryUrl, total)
      } catch (err) {
        console.error('[abandoned-cart] no se pudo fijar checkout_url del carrito:', err)
      }
    }

    // 7. Marcar como enviado -> nunca se reenvía.
    await admin
      .from('mailerlite_abandoned_cart_events')
      .update({
        sent_at: new Date().toISOString(),
        mailerlite_order_id: orderId,
        recovery_token_id: tokenId,
        last_error: null,
      })
      .eq('payment_attempt_id', row.payment_attempt_id)

    return 'sent'
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error desconocido enviando a MailerLite'
    await admin
      .from('mailerlite_abandoned_cart_events')
      .update({ last_error: message.slice(0, 500) })
      .eq('payment_attempt_id', row.payment_attempt_id)
    return 'failed'
  }
}

export async function processAbandonedCarts(opts: { limit?: number } = {}): Promise<ProcessResult> {
  const admin = createAdminClient()
  const limit = opts.limit ?? 50

  const { data, error } = await admin.rpc('list_abandoned_cart_attempts_for_mailerlite', {
    p_after_hours: ABANDONED_CART_STALE_AFTER_HOURS,
    p_limit: limit,
  })

  if (error) throw new Error(`No se pudo listar carritos abandonados: ${error.message}`)

  const rows = (data ?? []) as AbandonedRow[]
  const result: ProcessResult = { processed: rows.length, sent: 0, skipped: 0, failed: 0 }

  for (const row of rows) {
    try {
      const outcome = await sendOne(row)
      result[outcome] += 1
    } catch (err) {
      console.error(`[abandoned-cart] fallo procesando ${row.payment_attempt_id}:`, err)
      result.failed += 1
    }
  }

  return result
}
