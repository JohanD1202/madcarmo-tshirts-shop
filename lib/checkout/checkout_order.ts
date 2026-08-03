import { createClient } from '@/lib/supabase/client'
import type { CartItem } from '@/types/cart'
import type { CheckoutBuyerInfo, CheckoutSummary } from '@/types/checkout'
import type { OrderInsert, OrderItemInsert } from '@/types/database'
import { computeRecipientName } from './checkout_utils'

function buildOrderInsert(profileId: string, buyerInfo: CheckoutBuyerInfo, summary: CheckoutSummary): OrderInsert {
  const { customer, shippingAddress, recipient, notes } = buyerInfo

  return {
    profile_id: profileId,
    recipient_name: recipient.name.trim(),
    recipient_document_type: recipient.documentType || null,
    recipient_document_number: recipient.documentNumber.trim() || null,
    shipping_department: shippingAddress.department,
    shipping_city: shippingAddress.city,
    shipping_address: shippingAddress.address.trim(),
    shipping_complement: shippingAddress.complement.trim() || null,
    shipping_notes: notes.trim() || null,
    shipping_phone: shippingAddress.phone.trim(),
    customer_name: computeRecipientName(customer),
    customer_document: customer.documentNumber.trim(),
    customer_phone: customer.phone.trim(),
    subtotal: summary.subtotal,
    discount: summary.discount,
    // Sin lógica de tarifas de envío todavía: queda NULL, listo para que
    // una futura integración lo calcule y actualice el pedido.
    shipping_cost: null,
    // No incluye envío a propósito (todavía no hay tarifa): el total se
    // recalculará cuando exista costo de envío real.
    total: summary.total,
    status: 'pending',
  }
}

function buildOrderItemsInsert(orderId: string, items: CartItem[]): OrderItemInsert[] {
  return items.map((item) => ({
    order_id: orderId,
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

export type CreateOrderParams = {
  profileId: string
  buyerInfo: CheckoutBuyerInfo
  items: CartItem[]
  summary: CheckoutSummary
}

export type CreateOrderResult = {
  id: string
  reference: string
}

// Crea el pedido (orders + order_items). No crea nada en `payment` a
// propósito: ese registro lo creará la futura integración con la pasarela
// (Wompi u otra) cuando exista, no el checkout. Si el insert de
// order_items falla, se revierte el pedido recién creado (no hay
// transacción multi-tabla disponible vía supabase-js) para no dejar un
// pedido "fantasma" sin items.
export async function createOrder({ profileId, buyerInfo, items, summary }: CreateOrderParams): Promise<CreateOrderResult> {
  const supabase = createClient()

  const { data: order, error: orderError } = await supabase
    .from('orders')
    .insert(buildOrderInsert(profileId, buyerInfo, summary))
    .select('id, reference')
    .single()

  if (orderError || !order) {
    throw new Error(orderError?.message ?? 'No se pudo crear el pedido')
  }

  const { error: itemsError } = await supabase
    .from('order_items')
    .insert(buildOrderItemsInsert(order.id, items))

  if (itemsError) {
    await supabase.from('orders').delete().eq('id', order.id)
    throw new Error(itemsError.message)
  }

  return order
}
