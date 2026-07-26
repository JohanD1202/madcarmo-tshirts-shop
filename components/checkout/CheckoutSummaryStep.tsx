'use client'

import type { CartItem } from '@/types/cart'
import type { CheckoutSummary } from '@/types/checkout'
import CartItemRow from '@/components/cart/CartItemRow'
import CheckoutTotals from './CheckoutTotals'

type CheckoutSummaryStepProps = {
  items: CartItem[]
  summary: CheckoutSummary
  onChangeQuantity: (tshirtId: string, variantId: string, quantity: number) => void
  onRemove: (tshirtId: string, variantId: string) => void
}

export default function CheckoutSummaryStep({ items, summary, onChangeQuantity, onRemove }: CheckoutSummaryStepProps) {
  return (
    <div>
      {items.map((item) => (
        <CartItemRow
          key={`${item.tshirtId}-${item.variantId}`}
          item={item}
          onChangeQuantity={(quantity) => onChangeQuantity(item.tshirtId, item.variantId, quantity)}
          onRemove={() => onRemove(item.tshirtId, item.variantId)}
        />
      ))}

      <div className="pt-4">
        <CheckoutTotals summary={summary} />
      </div>
    </div>
  )
}
