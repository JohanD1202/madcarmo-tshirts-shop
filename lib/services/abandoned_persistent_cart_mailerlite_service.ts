import { createAdminClient } from '@/lib/supabase/admin'
import { ABANDONED_CART_MAILERLITE_AFTER_MINUTES } from '@/lib/constants/abandoned_cart'
import { enrichCartLines, type ServerCartLine } from '@/lib/cart/cart_enrichment'
import { getProductSlugMap, PRODUCT_URL_SEGMENT } from '@/lib/services/checkout_recovery_service'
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
import type { CartItem } from '@/types/cart'

// Pipeline "CARRITO ABANDONADO" -> MailerLite E-commerce API.
//
// Se apoya en el carrito PERSISTENTE server-side (public.carts /
// public.cart_items, Fase 2) de un usuario AUTENTICADO que agregó productos
// y quedó inactivo. Se envía a MailerLite como un order `pending` SIN
// `checkout_url` -> MailerLite lo clasifica como carrito puro y dispara la
// automatización `abandoned_cart` = **Carrito Abandonado**. (El caso "entró
// al pago y no lo completó" lo cubre el otro pipeline, sobre payment_attempts
// -> abandoned_cart_mailerlite_service.ts.)
//
// La definición de "carrito abandonado" y todas las exclusiones (sin compra,
// sin pago, checkout no iniciado tras la última edición, ya enviado para el
// ciclo vigente) las decide la RPC list_abandoned_carts_for_mailerlite. La
// idempotencia la da mailerlite_abandoned_cart_sends (PK cart_id).
//
// TOLERANTE A FALLOS: nada acá lanza hacia el cron; cada carrito se procesa
// aislado y un error de MailerLite (caído / rate limit / rechazo) solo marca
// `last_error` y sigue con el siguiente. NUNCA toca checkout, Wompi, stock,
// reservas, órdenes ni el newsletter.
//
// SOLO SERVIDOR. Único caller: app/api/cron/abandoned-carts/route.ts.

const MAX_ATTEMPTS = 5

type AbandonedCartRow = {
  cart_id: string
  profile_id: string
  email: string
  full_name: string | null
  phone: string | null
  last_activity_at: string
}

export type ProcessResult = {
  processed: number
  sent: number
  skipped: number
  failed: number
}

type AdminClient = ReturnType<typeof createAdminClient>

async function readCartLines(admin: AdminClient, cartId: string): Promise<ServerCartLine[]> {
  const { data, error } = await admin
    .from('cart_items')
    .select('product_type, product_id, variant_id, size, quantity')
    .eq('cart_id', cartId)

  if (error) throw new Error(`No se pudieron leer las líneas del carrito: ${error.message}`)

  return (data ?? []).map((r) => ({
    productType: r.product_type as ServerCartLine['productType'],
    productId: r.product_id as string,
    variantId: (r.variant_id as string | null) ?? null,
    size: (r.size as string | null) ?? null,
    quantity: r.quantity as number,
  }))
}

function toSyncItem(item: CartItem): EcommerceSyncItem {
  return {
    productType: item.productType,
    productId: item.productId,
    productName: item.name,
    unitPrice: item.price,
    imageUrl: item.image,
    color: item.color,
    size: item.size as string | null,
  }
}

async function sendOne(row: AbandonedCartRow): Promise<'sent' | 'skipped' | 'failed'> {
  const admin = createAdminClient()

  // Estado previo (defensivo ante carrera; la RPC ya excluye lo ya enviado
  // para el ciclo de abandono vigente y lo que agotó reintentos).
  const { data: existing } = await admin
    .from('mailerlite_abandoned_cart_sends')
    .select('attempts, sent_at, activity_at_send')
    .eq('cart_id', row.cart_id)
    .maybeSingle()

  if (
    existing?.sent_at &&
    existing.activity_at_send &&
    new Date(row.last_activity_at) <= new Date(existing.activity_at_send)
  ) {
    return 'skipped'
  }
  if ((existing?.attempts ?? 0) >= MAX_ATTEMPTS) return 'skipped'

  // Cuenta el intento ANTES de tocar MailerLite: un fallo o un crash igual
  // consume un reintento.
  await admin
    .from('mailerlite_abandoned_cart_sends')
    .upsert(
      { cart_id: row.cart_id, attempts: (existing?.attempts ?? 0) + 1 },
      { onConflict: 'cart_id' }
    )

  try {
    // 1. Líneas reales del carrito, enriquecidas server-side (nombre /
    //    imagen / slug / precio con promo vigente). El cobro real lo
    //    recalcula prepare_wompi_payment cuando el cliente vuelve; esto es
    //    solo para el contenido del correo.
    const lines = await readCartLines(admin, row.cart_id)
    const enriched = await enrichCartLines(lines)

    if (enriched.length === 0) {
      await admin
        .from('mailerlite_abandoned_cart_sends')
        .update({ last_error: 'El carrito no tiene líneas válidas (productos eliminados)' })
        .eq('cart_id', row.cart_id)
      return 'failed'
    }

    // 2. name / phone del suscriptor -> {$name} en la plantilla. No fatal.
    try {
      await upsertEcommerceSubscriber(row.email, { name: row.full_name, phone: row.phone })
    } catch (err) {
      console.error('[carrito-abandonado] no se pudieron sincronizar name/phone del suscriptor:', err)
    }

    // 3. URLs públicas de producto (slug vigente) para la sync de productos.
    const slugMap = await getProductSlugMap(
      enriched.map((i) => ({ product_type: i.productType, product_id: i.productId }))
    )
    const productUrlFor = (item: CartItem): string => {
      const slug = slugMap.get(`${item.productType}:${item.productId}`)
      return slug ? `${siteUrl()}/${PRODUCT_URL_SEGMENT[item.productType]}/${slug}` : siteUrl()
    }

    // 4. ecommerce_product_id por línea (creación perezosa en MailerLite).
    const orderItems: MailerLiteOrderItemInput[] = []
    for (const item of enriched) {
      const syncItem = toSyncItem(item)
      const ecommerceProductId = await resolveMailerLiteProductId(admin, syncItem, productUrlFor(item))
      orderItems.push({
        ecommerce_product_id: ecommerceProductId,
        variant: variantLabel(syncItem),
        quantity: item.quantity,
        price: item.price,
      })
    }

    const total = enriched.reduce((sum, i) => sum + i.price * i.quantity, 0)

    // 5. Order `pending` con stage:'cart' -> dispara `abandoned_cart`
    //    (= automatización "Carrito Abandonado"). El discriminador es `stage`,
    //    NO la presencia de checkout_url.
    const { orderId, cartId } = await createPendingEcommerceOrder({
      email: row.email,
      items: orderItems,
      totalPrice: total,
      stage: 'cart',
    })

    // 6. checkout_url del carrito = /carrito. Es el destino del botón
    //    "FINALIZAR PEDIDO" que el bloque de correo de MailerLite genera
    //    automáticamente (no hay campo editable). Para un usuario autenticado
    //    su carrito ya vive en el servidor: llegar a /carrito con sesión lo
    //    muestra tal cual, sin reconstruir nada ni romper el carrito actual.
    //    No fatal: sin esto la automatización igual sale, solo queda el botón
    //    sin enlace.
    if (cartId) {
      try {
        await setEcommerceCartCheckoutUrl(cartId, `${siteUrl()}/carrito`, total)
      } catch (err) {
        console.error('[carrito-abandonado] no se pudo fijar checkout_url del carrito:', err)
      }
    }

    // 7. Marcar como enviado para este ciclo de abandono.
    await admin
      .from('mailerlite_abandoned_cart_sends')
      .update({
        sent_at: new Date().toISOString(),
        activity_at_send: row.last_activity_at,
        mailerlite_order_id: orderId,
        last_error: null,
      })
      .eq('cart_id', row.cart_id)

    return 'sent'
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Error desconocido enviando a MailerLite'
    await admin
      .from('mailerlite_abandoned_cart_sends')
      .update({ last_error: message.slice(0, 500) })
      .eq('cart_id', row.cart_id)
    return 'failed'
  }
}

export async function processAbandonedPersistentCarts(opts: { limit?: number } = {}): Promise<ProcessResult> {
  const admin = createAdminClient()
  const limit = opts.limit ?? 50

  const { data, error } = await admin.rpc('list_abandoned_carts_for_mailerlite', {
    p_after_minutes: ABANDONED_CART_MAILERLITE_AFTER_MINUTES,
    p_limit: limit,
  })

  if (error) throw new Error(`No se pudo listar carritos abandonados: ${error.message}`)

  const rows = (data ?? []) as AbandonedCartRow[]
  const result: ProcessResult = { processed: rows.length, sent: 0, skipped: 0, failed: 0 }

  // Solo suscriptores ACTIVOS del Newsletter reciben "Carrito Abandonado".
  // La RPC ya filtra; esto es la defensa justo antes de MailerLite. No
  // elegible -> 'skipped' sin escribir nada ni llamar a MailerLite. Si la
  // consulta falla, se lanza: no se envía nada.
  const subscribed = await getConfirmedNewsletterEmailsAmong(rows.map((r) => r.email ?? ''))

  for (const row of rows) {
    if (!subscribed.has((row.email ?? '').trim().toLowerCase())) {
      result.skipped += 1
      continue
    }
    try {
      const outcome = await sendOne(row)
      result[outcome] += 1
    } catch (err) {
      console.error(`[carrito-abandonado] fallo procesando ${row.cart_id}:`, err)
      result.failed += 1
    }
  }

  return result
}
