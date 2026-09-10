import type { WompiCheckoutPayload } from '@/types/database'
import type { Ga4Item } from './ga4_dataclayer'
import { sendGa4MeasurementEvent } from './ga4_measurement_protocol_client'

// SOLO SERVIDOR. Arma y envía el evento `purchase` de GA4 (Measurement
// Protocol) — único caller: lib/payments/wompi_payment_service.ts, dentro
// del guard "aprobado + primera vez" y envuelto en after() (ver ese
// archivo).
//
// Fuente de los datos económicos: EXCLUSIVAMENTE
// payment_attempts.checkout_payload — el snapshot que prepare_wompi_payment
// ya congeló con el precio/promociones/cupón/envío REALES cobrados por
// Wompi. Nunca se recalcula contra precios/promociones vigentes al momento
// de enviar el evento (una promoción pudo cambiar o vencer después de la
// compra) y nunca se toca orders/order_items para esto — el mismo snapshot
// que creó el pedido es, por construcción, exactamente lo que el pedido
// terminó teniendo.
//
// SIN PII: solo se leen subtotal/descuentos/envío/total e items
// (producto/variante/precio/cantidad) de checkout_payload — nunca
// customer_name/customer_email/customer_document/customer_phone/
// shipping_address ni ningún otro dato identificable, aunque estén en el
// mismo objeto.
//
// CONSENTIMIENTO DE ANALÍTICA: `clientId` llega desde
// payment_attempts.ga_client_id, que solo se puebla si el comprador aceptó
// la medición en el navegador (getGa4Identity() está gateada por
// hasAnalyticsConsent(), ver lib/analytics/ga4_identity.ts). Por eso este
// módulo trata "sin clientId" como "sin consentimiento" y NO envía el
// evento — ya no se genera un client_id aleatorio de reemplazo. Si el
// comprador aceptó, el purchase se envía con su client_id real. La lógica
// de pago y de finalización del pedido no depende de esto en absoluto.
export type SendGa4PurchaseEventInput = {
  orderReference: string
  clientId: string | null
  sessionId: string | null
  checkoutPayload: WompiCheckoutPayload
}

function toGa4Item(item: WompiCheckoutPayload['items'][number]): Ga4Item {
  const variant = [item.color, item.size].filter((v) => v && v !== '').join(' / ')

  return {
    // item_id = referencia comercial estable (MDC-XXXX/MDCG-XXXX/referencia
    // de Combo), NUNCA variant_id/product_id (UUID) — mismo criterio que
    // cartItemToGa4Item (client-side). Fallback a product_id solo si algún
    // día un item quedara sin product_reference resuelta (no debería
    // ocurrir: prepare_wompi_payment siempre la puebla).
    item_id: item.product_reference || item.product_id,
    item_name: item.product_name,
    item_category: item.product_type,
    ...(variant ? { item_variant: variant } : {}),
    price: item.unit_price,
    quantity: item.quantity,
  }
}

export async function sendGa4PurchaseEvent(input: SendGa4PurchaseEventInput): Promise<void> {
  const { orderReference, clientId, sessionId, checkoutPayload } = input

  // Sin client_id = sin consentimiento de analítica (o captura fallida): NO
  // se envía el `purchase` a GA4. El pedido ya está creado, pagado y con su
  // stock consumido — esto no lo afecta. session_id NUNCA se inventa: sin
  // uno real, se omite del payload.
  if (!clientId) {
    console.log('[ga4-mp] purchase no enviado: sin client_id (sin consentimiento de analítica)', {
      order: orderReference,
    })
    return
  }

  await sendGa4MeasurementEvent({
    client_id: clientId,
    events: [
      {
        name: 'purchase',
        params: {
          transaction_id: orderReference,
          currency: 'COP',
          value: checkoutPayload.total,
          shipping: checkoutPayload.shipping_cost,
          ...(sessionId ? { session_id: sessionId, engagement_time_msec: 1 } : {}),
          items: checkoutPayload.items.map(toGa4Item),
        },
      },
    ],
  })
}
