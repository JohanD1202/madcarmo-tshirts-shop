import type { CartItem } from '@/types/cart'
import type { CheckoutCustomer, CheckoutSummary } from '@/types/checkout'
import { computeCartTotals } from '@/lib/cart/cart_utils'

// Cupón ya validado por applyDiscountCodeAction (ver hooks/useDiscountCode.ts)
// — nunca autoritativo por sí solo, ver comentario de computeCheckoutSummary.
// discountType/discountValue reflejan discount_codes.discount_type/
// discount_value (hoy MADCARMO10 es siempre 'percentage', pero el cálculo
// soporta 'fixed_amount' desde ya para no tener que tocar esto cuando se
// agreguen más códigos desde Admin).
export type AppliedDiscountCode = { code: string; discountType: 'percentage' | 'fixed_amount'; discountValue: number }

// `appliedDiscountCode` es una VISTA PREVIA: nunca se envía tal cual al
// servidor. prepare_wompi_payment vuelve a validar el código y a calcular
// el monto desde cero (ver evaluate_discount_code /
// 20260918020000_prepare_wompi_payment_discount_code.sql); esto es solo lo
// que se le muestra al comprador antes de pagar, para que la cifra que ve
// aquí y la que termina cobrándose coincidan en el caso normal. Calculado
// sobre `total` (ya neto de promociones de producto, ver computeCartTotals)
// — mismo criterio que el servidor: subtotal - descuento de promociones,
// nunca sobre el precio original.
export function computeCheckoutSummary(items: CartItem[], appliedDiscountCode: AppliedDiscountCode | null = null): CheckoutSummary {
  const { itemCount, originalSubtotal, discount, discountPercent, freeShipping, total } = computeCartTotals(items)

  const discountCodeAmount = !appliedDiscountCode
    ? 0
    : appliedDiscountCode.discountType === 'percentage'
      ? Math.round((total * appliedDiscountCode.discountValue) / 100)
      : Math.min(appliedDiscountCode.discountValue, total)

  return {
    itemCount,
    subtotal: originalSubtotal,
    discount,
    discountPercent,
    discountCodeAmount,
    discountCodePercent: appliedDiscountCode?.discountType === 'percentage' ? appliedDiscountCode.discountValue : 0,
    discountCodeApplied: appliedDiscountCode?.code ?? null,
    freeShipping,
    shippingCost: null,
    total: Math.max(total - discountCodeAmount, 0),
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
