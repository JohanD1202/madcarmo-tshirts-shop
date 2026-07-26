import type { CheckoutSummary } from '@/types/checkout'

type CheckoutTotalsProps = {
  summary: CheckoutSummary
}

export default function CheckoutTotals({ summary }: CheckoutTotalsProps) {
  return (
    <div className="text-sm">
      <div className="flex items-center justify-between text-gray-600 py-1">
        <span>Subtotal</span>
        <span>${summary.subtotal.toLocaleString('es-CO')}</span>
      </div>

      <div className="flex items-center justify-between text-gray-600 py-1">
        <span>Descuentos</span>
        <span>${summary.discount.toLocaleString('es-CO')}</span>
      </div>

      <div className="flex items-center justify-between text-gray-600 py-1">
        <span>Envío</span>
        <span>{summary.shippingCost === null ? 'Se calculará' : `$${summary.shippingCost.toLocaleString('es-CO')}`}</span>
      </div>

      <div className="flex items-center justify-between text-base font-medium border-t border-gray-200 mt-4 pt-4">
        <span>Total</span>
        <span>${summary.total.toLocaleString('es-CO')}</span>
      </div>
    </div>
  )
}
