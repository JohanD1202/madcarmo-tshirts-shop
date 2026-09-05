import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo } from '@/types/checkout'
import type { CheckoutOrderItemPayload, PrepareWompiPaymentParams } from '@/types/database'
import { computeRecipientName } from './checkout_utils'

// Función pura: arma los parámetros de la RPC prepare_wompi_payment a
// partir del estado del checkout, sin tocar Supabase (eso vive en
// checkout_order_repository.ts). Cada item ya trae quantity y unit_price
// (precio final ya con descuento, solo para mostrar en el snapshot que
// arma el navegador) — prepare_wompi_payment vuelve a resolver el precio
// real server-side y nunca confía en unit_price acá. Sin p_subtotal/
// p_discount/p_total: nunca decidían de verdad el monto a cobrar (ver
// 20260821000000_newsletter_first_purchase_discount.sql), y
// prepare_wompi_payment ni siquiera los recibe.
function buildOrderItemsPayload(items: CartItem[]): CheckoutOrderItemPayload[] {
  return items.map((item) => ({
    variant_id: item.variantId,
    product_id: item.productId,
    product_type: item.productType,
    quantity: item.quantity,
    unit_price: item.price,
    product_name: item.name,
    color: item.color,
    size: item.size,
    image_url: item.image,
  }))
}

export function buildPrepareWompiPaymentParams(
  buyerInfo: CheckoutBuyerInfo,
  items: CartItem[],
  discountCode?: string | null,
  // Medición GA4 (best-effort, ver lib/analytics/ga4_identity.ts) — ausentes
  // del payload cuando no se capturaron (nunca se envía un string vacío ni
  // un valor inventado). prepare_wompi_payment los persiste tal cual en
  // payment_attempts.ga_client_id/ga_session_id, sin validarlos ni usarlos
  // para nada del precio/stock/reserva.
  gaClientId?: string | null,
  gaSessionId?: string | null
): PrepareWompiPaymentParams {
  const { customer, shippingAddress, recipient, notes } = buyerInfo
  const trimmedDiscountCode = discountCode?.trim() || null

  return {
    p_recipient_name: recipient.name.trim(),
    p_recipient_document_type: recipient.documentType,
    p_recipient_document_number: recipient.documentNumber.trim(),
    p_shipping_department: shippingAddress.department,
    p_shipping_city: shippingAddress.city,
    p_shipping_address: shippingAddress.address.trim(),
    p_shipping_neighborhood: shippingAddress.neighborhood.trim(),
    p_shipping_complement: shippingAddress.complement.trim(),
    p_shipping_notes: notes.trim(),
    p_shipping_phone: shippingAddress.phone.trim(),
    p_customer_name: computeRecipientName(customer),
    p_customer_email: customer.email.trim(),
    p_customer_document: customer.documentNumber.trim(),
    p_customer_phone: customer.phone.trim(),
    p_items: buildOrderItemsPayload(items),
    // Se envía tal cual (ya normalizado a mayúsculas por el input del
    // checkout, ver hooks/useDiscountCode.ts) — prepare_wompi_payment
    // vuelve a validarlo de forma autoritativa, nunca se confía en el %
    // que esta vista previa haya mostrado.
    ...(trimmedDiscountCode ? { p_discount_code: trimmedDiscountCode } : {}),
    ...(gaClientId ? { p_ga_client_id: gaClientId } : {}),
    ...(gaSessionId ? { p_ga_session_id: gaSessionId } : {}),
  }
}
