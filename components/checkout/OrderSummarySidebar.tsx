import type { CartItem } from '@/types/cart'
import type { CheckoutSummary } from '@/types/checkout'
import CheckoutSummaryItem from './CheckoutSummaryItem'
import CheckoutTotals from './CheckoutTotals'

type OrderSummarySidebarProps = {
  items: CartItem[]
  summary: CheckoutSummary
}

export default function OrderSummarySidebar({ items, summary }: OrderSummarySidebarProps) {
  return (
    <div>
      <h2 className="font-semibold mb-2">Resumen del pedido</h2>

      <div className="max-h-80 overflow-y-auto pr-1">
        {items.map((item) => (
          <CheckoutSummaryItem key={`${item.productType}-${item.productId}-${item.variantId}-${item.size}`} item={item} />
        ))}
      </div>

      <div className="mt-4 pt-4 border-t border-gray-200 dark:border-gray-800">
        <CheckoutTotals summary={summary} />
      </div>
    </div>
  )
}
