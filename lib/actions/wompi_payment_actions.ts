'use server'

import { createClient } from '@/lib/supabase/server'
import { prepareWompiPayment } from '@/lib/checkout/checkout_order'
import { getServerCart } from '@/lib/cart/cart_service'
import { buildWompiCheckoutUrl, fetchWompiTransaction } from '@/lib/payments/wompi_client'
import { processWompiTransactionUpdate } from '@/lib/payments/wompi_payment_service'
import type { CheckoutBuyerInfo } from '@/types/checkout'
import type { WompiPaymentAttemptStatusResult } from '@/types/database'

function siteUrl(path: string): string {
  const base = (process.env.NEXT_PUBLIC_SITE_URL ?? '').replace(/\/+$/, '')
  return `${base}${path}`
}

export type StartWompiPaymentResult = { ok: true; checkoutUrl: string } | { ok: false; error: string }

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
  discountCode?: string | null
): Promise<StartWompiPaymentResult> {
  try {
    const items = await getServerCart()
    if (items.length === 0) {
      return { ok: false, error: 'Tu carrito está vacío o cambió. Vuelve al carrito y revísalo.' }
    }

    const attempt = await prepareWompiPayment({ buyerInfo, items, discountCode })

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
