'use server'

import { getOrderTracking } from '@/lib/services/orders_service'
import {
  ORDER_REFERENCE_PATTERN,
  ORDER_REFERENCE_EMPTY_ERROR,
  ORDER_REFERENCE_INVALID_FORMAT_ERROR,
  CUSTOMER_DOCUMENT_EMPTY_ERROR,
  ORDER_TRACKING_NOT_FOUND_ERROR,
  ORDER_TRACKING_UNEXPECTED_ERROR,
} from '@/lib/constants/order_reference'
import { checkRateLimit, withIpRateLimit, RATE_LIMITED_MESSAGE } from '@/lib/security/rate_limit'
import type { PublicOrderDetail } from '@/types/database'

export type TrackOrderResult = { error: string } | { order: PublicOrderDetail }

// Server Action (no ruta GET con query params): la cédula del comprador
// es un dato personal y no debe viajar en una URL (historial del
// navegador, logs de servidor, header Referer). RastrearPedidoForm la
// invoca directamente desde el cliente y renderiza el resultado sin
// navegar — ver también getOrderTracking, que valida ambos datos en una
// única consulta para no filtrar cuál de los dos fue incorrecto.
export async function trackOrderAction(reference: string, customerDocument: string): Promise<TrackOrderResult> {
  const ref = reference.trim()
  const document = customerDocument.trim()

  if (!ref) return { error: ORDER_REFERENCE_EMPTY_ERROR }
  if (!ORDER_REFERENCE_PATTERN.test(ref)) return { error: ORDER_REFERENCE_INVALID_FORMAT_ERROR }
  if (!document) return { error: CUSTOMER_DOCUMENT_EMPTY_ERROR }

  // Rate limit (Fase 1 · H3 + Fase 2 · M1): la referencia (ORD-NNNNNN) es
  // secuencial y la cédula de baja entropía — sin esto, es enumerable por
  // fuerza bruta y filtra PII. Dos cubos:
  //   * por IP  -> 10/10 min (un cliente real consulta 1-2 veces).
  //   * por referencia -> 5/hora: aunque el atacante rote IPs, no puede
  //     probar más de 5 cédulas por hora contra un mismo pedido.
  const [ipRl, refRl] = await Promise.all([
    withIpRateLimit('track-order', 10, 600),
    checkRateLimit({ key: `track-order-ref:${ref.toUpperCase()}`, max: 5, windowSeconds: 3600 }),
  ])
  if (!ipRl.allowed || !refRl.allowed) return { error: RATE_LIMITED_MESSAGE }

  try {
    const order = await getOrderTracking(ref, document)
    return order ? { order } : { error: ORDER_TRACKING_NOT_FOUND_ERROR }
  } catch {
    // No se propaga el error real (ver AppError en handleError): un
    // visitante público nunca debe ver detalles internos de Postgres/
    // Supabase, solo un mensaje genérico.
    return { error: ORDER_TRACKING_UNEXPECTED_ERROR }
  }
}
