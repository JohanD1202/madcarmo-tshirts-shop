import { STANDARD_SHIPPING_COST, FREE_SHIPPING_CITIES, FREE_SHIPPING_THRESHOLD } from './shipping_config'
import { normalizeCityName } from './shipping_city'

// ============================================================
// Motor de cálculo de envío (función pura)
// ============================================================
// Separa "por qué se calculó el envío" (reason) de "cómo se muestra"
// (lo decide CheckoutTotals). El checkout consume SOLO ShippingQuote — nunca
// las constantes de tarifa directamente — así que cambiar la fuente del
// precio (tarifa por ciudad, API de transportadora) es reimplementar
// resolveShipping, sin tocar UI ni el flujo de pago.
//
// Autoridad real del cobro: prepare_wompi_payment (ver
// 20261006000000_shipping_cost_rules.sql) reproduce esta misma regla
// server-side y persiste el resultado en la orden. Esto es la vista previa.

export type ShippingReason =
  // Algún item del carrito tiene una promoción de envío gratis vigente.
  | 'free_shipping_promo'
  // El subtotal (ya neto de promociones de producto) alcanza el umbral.
  | 'order_threshold'
  // La ciudad de envío tiene envío gratis siempre (ej. Tuluá).
  | 'local_city'
  // Tarifa estándar.
  | 'standard'

export type ShippingQuote = {
  shippingCost: number
  isFree: boolean
  reason: ShippingReason
  // false si `city` viene vacío / sin resolver: el llamador puede mostrar
  // "Por calcular" en vez de la tarifa estándar hasta que se elija ciudad.
  cityResolved: boolean
}

export type ShippingInput = {
  // Subtotal YA neto de promociones de producto — mismo criterio que la
  // regla vigente del umbral en computeCartTotals. Nunca el precio original
  // ni el total tras cupón.
  subtotal: number
  city: string
  // true si algún item trae una promoción de envío gratis vigente
  // (CartItem.freeShipping). No se recalcula acá: se recibe ya resuelto.
  hasFreeShippingPromo?: boolean
}

// ¿La ciudad indicada tiene envío gratis permanente? Match robusto por
// nombre normalizado (sin tildes / mayúsculas).
export function isFreeShippingCity(city: string): boolean {
  const key = normalizeCityName(city)
  return key !== '' && FREE_SHIPPING_CITIES.some((c) => c.key === key)
}

// Prioridad (ver diagrama de la tarea): envío gratis por promoción de
// producto → por umbral de pedido → por ciudad local → tarifa estándar.
// Las tres primeras dan el mismo resultado ($0); el orden solo fija `reason`.
export function resolveShipping({ subtotal, city, hasFreeShippingPromo = false }: ShippingInput): ShippingQuote {
  const cityResolved = normalizeCityName(city) !== ''

  if (hasFreeShippingPromo) {
    return { shippingCost: 0, isFree: true, reason: 'free_shipping_promo', cityResolved }
  }
  if (subtotal >= FREE_SHIPPING_THRESHOLD) {
    return { shippingCost: 0, isFree: true, reason: 'order_threshold', cityResolved }
  }
  if (isFreeShippingCity(city)) {
    return { shippingCost: 0, isFree: true, reason: 'local_city', cityResolved }
  }
  return { shippingCost: STANDARD_SHIPPING_COST, isFree: false, reason: 'standard', cityResolved }
}
