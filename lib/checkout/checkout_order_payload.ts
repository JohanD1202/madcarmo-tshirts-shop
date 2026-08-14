import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo, CheckoutSummary } from '@/types/checkout'
import type { CheckoutOrderItemPayload, CreateCheckoutOrderParams } from '@/types/database'
import { computeRecipientName } from './checkout_utils'

// Pasarela prevista para cuando exista integración real (ver
// create_checkout_order en Postgres) — todavía no se integra Wompi, solo
// se deja el registro de payment preparado con este valor.
const PAYMENT_PROVIDER = 'wompi'

// Función pura: arma los parámetros de la RPC create_checkout_order a
// partir del estado del checkout, sin tocar Supabase (eso vive en
// checkout_order_repository.ts). Cada item ya trae quantity y unit_price
// (precio final ya con descuento), de los que se deriva el subtotal de
// esa línea (quantity * unit_price) — no existe una columna `subtotal`
// propia en order_items, así que no se envía ninguna; el valor sigue
// siendo derivable en cualquier momento desde las dos columnas que sí
// existen.
function buildOrderItemsPayload(items: CartItem[]): CheckoutOrderItemPayload[] {
  return items.map((item) => ({
    variant_id: item.variantId,
    product_id: item.tshirtId,
    quantity: item.quantity,
    unit_price: item.price,
    product_name: item.name,
    color: item.color,
    size: item.size,
    image_url: item.image,
  }))
}

export function buildCreateCheckoutOrderParams(
  buyerInfo: CheckoutBuyerInfo,
  items: CartItem[],
  summary: CheckoutSummary
): CreateCheckoutOrderParams {
  const { customer, shippingAddress, recipient, notes } = buyerInfo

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
    p_subtotal: summary.subtotal,
    p_discount: summary.discount,
    // El servidor resta su propio cálculo verificado del descuento
    // Newsletter a partir de ESTE valor (ver
    // create_checkout_order/20260821000000_newsletter_first_purchase_discount.sql)
    // — nunca de summary.total, que ya lo trae restado para la UI.
    p_total: summary.totalBeforeNewsletterDiscount,
    p_payment_provider: PAYMENT_PROVIDER,
    p_items: buildOrderItemsPayload(items),
  }
}
