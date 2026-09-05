'use server'

import { createClient } from '@/lib/supabase/server'
import { prepareWompiPayment } from '@/lib/checkout/checkout_order'
import { getServerCart } from '@/lib/cart/cart_service'
import { buildWompiCheckoutUrl, fetchWompiTransaction } from '@/lib/payments/wompi_client'
import { processWompiTransactionUpdate } from '@/lib/payments/wompi_payment_service'
import { checkRateLimit, withIpRateLimit } from '@/lib/security/rate_limit'
import type { CheckoutBuyerInfo } from '@/types/checkout'
import type { WompiPaymentAttemptStatusResult } from '@/types/database'

function siteUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/+$/, '')
  return `${base}${path}`
}

export type StartWompiPaymentResult = { ok: true; checkoutUrl: string } | { ok: false; error: string }

// Identidad GA4 capturada best-effort en el navegador (ver
// lib/analytics/ga4_identity.ts) — ambos campos pueden ser null (bloqueador,
// sin consentimiento, timeout) sin que eso afecte el checkout en absoluto.
export type StartWompiPaymentGaIdentity = { clientId: string | null; sessionId: string | null }

// Reemplaza al viejo flujo "crear pedido y mostrar éxito in-page": prepara
// el intento de pago (prepareWompiPayment, recalcula el precio real
// server-side) y devuelve la URL de Web Checkout de Wompi ya firmada, para
// que PaymentMethodStep redirija al navegador. Nunca crea un pedido acá.
//
// Devuelve { error } en vez de lanzar: un Server Action que lanza cruza el
// límite servidor/cliente de forma menos predecible (mismo criterio ya
// usado en el resto de Server Actions de este proyecto, ver
// lib/actions/admin_orders_actions.ts) — acá interesa además preservar el
// mensaje real de validación (carrito vacío, producto ya no disponible,
// etc.), así que se captura todo dentro de la función.
//
// Fase 2: las LÍNEAS del pedido se obtienen del carrito SERVER-SIDE
// (getServerCart -> cart_get + enriquecimiento), NUNCA del navegador. El
// cliente solo envía datos del comprador y el cupón. Así no hay ninguna
// vía por la que se pueda manipular producto, cantidad, precio, subtotal,
// descuento o total desde el frontend — prepare_wompi_payment además
// vuelve a resolver el precio de forma autoritativa.
export async function startWompiPaymentAction(
  buyerInfo: CheckoutBuyerInfo,
  discountCode?: string | null,
  // Medición GA4 (Fase de atribución de purchase): viaja tal cual hasta
  // prepare_wompi_payment -> payment_attempts.ga_client_id/ga_session_id.
  // Nunca se valida ni se usa para decidir nada del pago — ver
  // lib/checkout/checkout_order.ts.
  gaIdentity?: StartWompiPaymentGaIdentity | null
): Promise<StartWompiPaymentResult> {
  try {
    // Rate limit del inicio de pago (Fase 2): prepare_wompi_payment RESERVA
    // stock y crea un payment_attempt, está abierto a `anon` y sin límite es
    // un vector de bloqueo de inventario y de spam de intentos. Se limita
    // por IP y por email del comprador.
    //
    // FAIL-CLOSED a propósito (revisión Fase 2): esta operación consume
    // recursos (reserva de stock). Si el rate limiter falla, se rechaza el
    // intento en vez de dejarlo pasar. Riesgo residual acotado: el limiter
    // (RPC rate_limit_hit) es un upsert de una fila sobre la MISMA base que
    // prepare_wompi_payment — si aquél falla, este también fallaría por su
    // cuenta un instante después, así que "fail-closed" casi nunca rechaza
    // un pago que de otro modo se habría completado; solo un fallo aislado
    // en rate_limit_hit podría bloquear el checkout (observable en los logs
    // "[rate-limit] ..."). Ver lib/security/rate_limit.ts.
    const emailKey = buyerInfo.customer.email.trim().toLowerCase()
    const [ipRl, emailRl] = await Promise.all([
      withIpRateLimit('checkout-prepare', 12, 600, { failOpen: false }),
      emailKey
        ? checkRateLimit({ key: `checkout-prepare-email:${emailKey}`, max: 20, windowSeconds: 3600, failOpen: false })
        : Promise.resolve({ allowed: true, retryAfterSeconds: 0 }),
    ])
    if (!ipRl.allowed || !emailRl.allowed) {
      return {
        ok: false,
        error: 'Demasiados intentos de pago en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
      }
    }

    const items = await getServerCart()
    if (items.length === 0) {
      return { ok: false, error: 'Tu carrito está vacío o cambió. Vuelve al carrito y revísalo.' }
    }

    const attempt = await prepareWompiPayment({
      buyerInfo,
      items,
      discountCode,
      gaClientId: gaIdentity?.clientId ?? null,
      gaSessionId: gaIdentity?.sessionId ?? null,
    })

    const redirectUrl = siteUrl(`/carrito/retorno?ref=${encodeURIComponent(attempt.reference)}`)
    const checkoutUrl = buildWompiCheckoutUrl({
      reference: attempt.reference,
      amountInCents: attempt.amountInCents,
      currency: attempt.currency,
      redirectUrl,
      customerEmail: buyerInfo.customer.email.trim() || undefined,
    })

    return { ok: true, checkoutUrl }
  } catch (err) {
    console.error('Error preparando el pago con Wompi', err)
    return { ok: false, error: err instanceof Error ? err.message : 'No se pudo iniciar el pago. Intenta de nuevo en unos segundos.' }
  }
}

// Usada por la página de retorno (app/carrito/retorno/page.tsx). NUNCA es
// la fuente de verdad por sí misma: lee el estado real ya guardado en
// payment_attempts y, si sigue pendiente y hay un transaction id
// disponible (del propio query param `id` que agrega Wompi al volver),
// consulta la API de Wompi en vivo y dispara el mismo camino de
// finalización que usa el webhook de eventos — así el pedido queda listo
// aunque el cliente vuelva antes de que el webhook async haya llegado, sin
// que la página de retorno decida nada por sí misma (la decisión sigue
// siendo de processWompiTransactionUpdate, verificada contra Wompi).
export async function getWompiReturnStatusAction(
  reference: string,
  wompiTransactionId?: string
): Promise<WompiPaymentAttemptStatusResult | null> {
  const supabase = await createClient()
  const { data, error } = await supabase.rpc('get_wompi_payment_attempt_status', { p_reference: reference }).maybeSingle()

  if (error || !data) return null

  const status = data as WompiPaymentAttemptStatusResult
  // 'error' también reintenta (no solo 'pending'): es el único estado no
  // terminal de verdad (ver finalize_wompi_payment_attempt) — significa
  // "Wompi puede haber aprobado el pago pero algo interno falló creando el
  // pedido", nunca "Wompi ya dijo que no". Sin este segundo estado acá, un
  // fallo interno server-side (webhook async ya corrió y quedó en 'error')
  // nunca se reintentaba: ni el webhook reintenta si ya devolvió 200, ni
  // esta página lo hacía porque exigía 'pending' exacto — el cliente veía
  // el error para siempre así Wompi hubiera aprobado realmente el cobro.
  // declined/voided/stock_conflict siguen sin reintentar: son decisiones
  // terminales reales (Wompi decidió, o la reserva ya no es válida).
  if (!['pending', 'error'].includes(status.status) || !wompiTransactionId) return status

  const transaction = await fetchWompiTransaction(wompiTransactionId)
  // Si el transaction id no corresponde a esta referencia, se ignora sin
  // procesar nada — evita que un `id` manipulado en la URL de retorno
  // dispare la finalización de un intento ajeno.
  if (!transaction || transaction.reference !== reference) return status

  try {
    const result = await processWompiTransactionUpdate(transaction)
    return {
      status: result.attempt_status as WompiPaymentAttemptStatusResult['status'],
      order_reference: result.order_reference,
    }
  } catch (err) {
    console.error(`Error verificando el pago ${reference} desde la página de retorno`, err)
    return status
  }
}
