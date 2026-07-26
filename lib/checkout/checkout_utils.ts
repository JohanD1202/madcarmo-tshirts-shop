import type { CartItem } from '@/types/cart'
import type { CheckoutSummary } from '@/types/checkout'
import { computeCartTotals } from '@/lib/cart/cart_utils'

export function computeCheckoutSummary(items: CartItem[]): CheckoutSummary {
  const { itemCount, subtotal } = computeCartTotals(items)
  const discount = 0

  return {
    itemCount,
    subtotal,
    discount,
    shippingCost: null,
    total: subtotal - discount,
  }
}
