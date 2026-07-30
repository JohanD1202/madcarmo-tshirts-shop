import type { CartItem } from '@/types/cart'
import type { CheckoutCustomer, CheckoutSummary } from '@/types/checkout'
import { computeCartTotals } from '@/lib/cart/cart_utils'

export function computeCheckoutSummary(items: CartItem[]): CheckoutSummary {
  const { itemCount, originalSubtotal, discount, discountPercent, freeShipping, total } = computeCartTotals(items)

  return {
    itemCount,
    subtotal: originalSubtotal,
    discount,
    discountPercent,
    freeShipping,
    shippingCost: null,
    total,
  }
}

// Nombre por defecto del destinatario (orders.recipient_name): nombre
// completo del comprador, omitiendo segundo nombre/apellido cuando están
// vacíos. Ej: "Juan David Pérez Gómez", o "Juan Pérez Gómez" sin segundo
// nombre.
export function computeRecipientName(customer: CheckoutCustomer): string {
  return [customer.firstName, customer.secondName, customer.lastName, customer.secondLastName]
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' ')
}
