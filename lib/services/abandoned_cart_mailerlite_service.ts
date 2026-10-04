import { createAdminClient } from '@/lib/supabase/admin'
import { ABANDONED_PAYMENT_MAILERLITE_AFTER_HOURS } from '@/lib/constants/abandoned_cart'
import { createRecoveryToken, getProductSlugMap, PRODUCT_URL_SEGMENT } from '@/lib/services/checkout_recovery_service'
import {
  resolveMailerLiteProductId,
  variantLabel,
  siteUrl,
  type EcommerceSyncItem,
} from '@/lib/mailerlite/ecommerce_sync'
import {
  createPendingEcommerceOrder,
  setEcommerceCartCheckoutUrl,
  upsertEcommerceSubscriber,
  type MailerLiteOrderItemInput,
} from '@/lib/mailerlite/ecommerce_client'
import { getConfirmedNewsletterEmailsAmong } from '@/lib/services/newsletter_service'
import type { WompiCheckoutPayload, WompiCheckoutPayloadItem } from '@/types/database'

// Pipeline "PAGO ABANDONADO" -> MailerLite E-commerce API.
//
// Se apoya en `payment_attempts` (fila que SOLO nace al pulsar "Pagar") y
// SIEMPRE fija `checkout_url` en el carrito de MailerLite -> MailerLite lo
// clasifica como "checkout iniciado" y dispara la automatización
// `abandoned_checkout` = **Pago Abandonado**. El correo de "Carrito
// Abandonado" (abandoned_cart) lo alimenta el otro pipeline, sobre el
// carrito persistente (abandoned_persistent_cart_mailerlite_service.ts).
//
// La ÚNICA definición de "pago abandonado" vive en la RPC
// list_abandoned_cart_attempts_for_mailerlite (misma que admin_list_customers)
// — este servicio no la reinterpreta: consume su salida. La idempotencia la
// da mailerlite_abandoned_cart_events (sent_at poblado = no reenviar).
//
// SOLO SERVIDOR. Único caller: app/api/cron/abandoned-carts/route.ts.

const MAILERLITE_MAX_ATTEMPTS = 5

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

// Mapea una línea del snapshot preciado (snake_case) a la forma normalizada
// que consume lib/mailerlite/ecommerce_sync.ts.
function toSyncItem(item: WompiCheckoutPayloadItem): EcommerceSyncItem {
  return {
    productType: item.product_type,
    productId: item.product_id,
    productName: item.product_name,
    unitPrice: item.unit_price,
    imageUrl: item.image_url,
    color: item.color,
    size: item.size as string | null,
  }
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
      console.error('[pago-abandonado] no se pudieron sincronizar name/phone del suscriptor:', err)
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
      const syncItem = toSyncItem(item)
      const ecommerceProductId = await resolveMailerLiteProductId(admin, syncItem, productUrlFor(item))
      orderItems.push({
        ecommerce_product_id: ecommerceProductId,
        variant: variantLabel(syncItem),
        quantity: item.quantity,
        price: item.unit_price,
      })
    }

    // 4. Token + URL de recuperación (destino del botón "FINALIZAR PEDIDO").
    const { token, tokenId } = await createRecoveryToken(row.payment_attempt_id)
    const recoveryUrl = `${siteUrl()}/carrito/recuperar/${token}`

    // 5. Order `pending` con stage:'checkout' -> dispara `abandoned_checkout`
    //    (= automatización "Pago Abandonado").
    const total = payload.total ?? 0
    const { orderId, cartId } = await createPendingEcommerceOrder({
      email,
      items: orderItems,
      totalPrice: total,
      stage: 'checkout',
    })

    // 6. checkout_url del carrito = enlace de recuperación con token. Es el
    //    destino del botón "FINALIZAR PEDIDO" (el bloque de correo lo genera
    //    automáticamente). No fatal: sin esto la automatización igual sale,
    //    solo queda el botón sin enlace.
    if (cartId) {
      try {
        await setEcommerceCartCheckoutUrl(cartId, recoveryUrl, total)
      } catch (err) {
        console.error('[pago-abandonado] no se pudo fijar checkout_url del carrito:', err)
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
    p_after_hours: ABANDONED_PAYMENT_MAILERLITE_AFTER_HOURS,
    p_limit: limit,
  })

  if (error) throw new Error(`No se pudo listar pagos abandonados: ${error.message}`)

  const rows = (data ?? []) as AbandonedRow[]
  const result: ProcessResult = { processed: rows.length, sent: 0, skipped: 0, failed: 0 }

  // Solo suscriptores ACTIVOS del Newsletter reciben "Pago Abandonado". La
  // RPC ya filtra; esto es la defensa justo antes de MailerLite (baja entre
  // el listado y el envío). No elegible -> 'skipped' sin escribir nada ni
  // llamar a MailerLite. Si la consulta falla, se lanza: no se envía nada.
  const subscribed = await getConfirmedNewsletterEmailsAmong(
    rows.map((r) => r.checkout_payload?.customer_email ?? '')
  )

  for (const row of rows) {
    const email = (row.checkout_payload?.customer_email ?? '').trim().toLowerCase()
    if (!subscribed.has(email)) {
      result.skipped += 1
      continue
    }
    try {
      const outcome = await sendOne(row)
      result[outcome] += 1
    } catch (err) {
      console.error(`[pago-abandonado] fallo procesando ${row.payment_attempt_id}:`, err)
      result.failed += 1
    }
  }

  return result
}
