import type { CartItem } from '@/types/cart'
import type { CheckoutCustomer, CheckoutSummary } from '@/types/checkout'
import { computeCartTotals } from '@/lib/cart/cart_utils'

export type NewsletterCheckoutPreview = { eligible: boolean; percentage: number }

const NO_NEWSLETTER_BENEFIT: NewsletterCheckoutPreview = { eligible: false, percentage: 0 }

// `newsletterBenefit` es una VISTA PREVIA (ver getNewsletterCheckoutBenefitAction):
// nunca se envía tal cual al servidor. create_checkout_order recalcula
// elegibilidad y monto desde cero (ver
// 20260821000000_newsletter_first_purchase_discount.sql); esto es solo lo
// que se le muestra al comprador antes de pagar, para que la cifra que ve
// aquí y la que termina cobrándose coincidan en el caso normal.
export function computeCheckoutSummary(items: CartItem[], newsletterBenefit: NewsletterCheckoutPreview = NO_NEWSLETTER_BENEFIT): CheckoutSummary {
  const { itemCount, originalSubtotal, discount, discountPercent, freeShipping, total } = computeCartTotals(items)

  const newsletterEligible = newsletterBenefit.eligible && newsletterBenefit.percentage > 0

  // Mismo criterio de "no acumular con una promoción ya aplicada" que
  // create_checkout_order: solo los items sin descuento de producto vigente
  // (price === originalPrice, ver types/cart.ts) entran en la base del
  // descuento Newsletter.
  const newsletterEligibleAmount = newsletterEligible
    ? items.reduce((sum, item) => (item.price === item.originalPrice ? sum + item.price * item.quantity : sum), 0)
    : 0
  const newsletterDiscount = newsletterEligible ? (newsletterEligibleAmount * newsletterBenefit.percentage) / 100 : 0

  return {
    itemCount,
    subtotal: originalSubtotal,
    discount,
    discountPercent,
    newsletterDiscount,
    newsletterDiscountPercent: newsletterDiscount > 0 ? newsletterBenefit.percentage : 0,
    newsletterEligible,
    freeShipping,
    shippingCost: null,
    total: Math.max(total - newsletterDiscount, 0),
    totalBeforeNewsletterDiscount: total,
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
