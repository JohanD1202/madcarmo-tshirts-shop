'use client'

import type { CartItem } from '@/types/cart'
import type { CheckoutSummary } from '@/types/checkout'
import type { DiscountCodeState } from '@/hooks/useDiscountCode'
import CartItemRow from '@/components/cart/CartItemRow'
import CheckoutTotals from './CheckoutTotals'

type CheckoutSummaryStepProps = {
  items: CartItem[]
  summary: CheckoutSummary
  discountCode: DiscountCodeState
  customerEmail: string
  onChangeQuantity: (
    productType: CartItem['productType'],
    productId: string,
    variantId: string,
    size: CartItem['size'],
    quantity: number
  ) => void
  onRemove: (productType: CartItem['productType'], productId: string, variantId: string, size: CartItem['size']) => void
  onContinue: () => void
}

// Sin validación propia (a diferencia de los otros pasos): revisar el
// pedido no tiene reglas que puedan fallar más allá de "el carrito no
// está vacío", ya garantizado antes de llegar al checkout (ver
// app/carrito/page.tsx). Continuar siempre avanza.
export default function CheckoutSummaryStep({
  items,
  summary,
  discountCode,
  customerEmail,
  onChangeQuantity,
  onRemove,
  onContinue,
}: CheckoutSummaryStepProps) {
  return (
    <div>
      {items.map((item) => (
        <CartItemRow
          key={`${item.productType}-${item.productId}-${item.variantId}-${item.size}`}
          item={item}
          onChangeQuantity={(quantity) => onChangeQuantity(item.productType, item.productId, item.variantId, item.size, quantity)}
          onRemove={() => onRemove(item.productType, item.productId, item.variantId, item.size)}
        />
      ))}

      <div className="pt-4">
        <CheckoutTotals summary={summary} discountCode={discountCode} customerEmail={customerEmail} />
      </div>

      <button
        type="button"
        onClick={onContinue}
        className="mt-6 self-start bg-black text-white px-8 py-3 rounded-full text-sm font-medium tracking-wide hover:bg-gray-800 transition"
      >
        Continuar
      </button>
    </div>
  )
}
