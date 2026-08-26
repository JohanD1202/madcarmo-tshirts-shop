import type { CheckoutSummary } from '@/types/checkout'
import type { DiscountCodeState } from '@/hooks/useDiscountCode'
import DiscountCodeField from './DiscountCodeField'

type CheckoutTotalsProps = {
  summary: CheckoutSummary
  discountCode: DiscountCodeState
  customerEmail: string
}

export default function CheckoutTotals({ summary, discountCode, customerEmail }: CheckoutTotalsProps) {
  return (
    <div className="text-sm">
      <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 py-1">
        <span>Precio original</span>
        <span className="font-bold">${summary.subtotal.toLocaleString('es-CO')}</span>
      </div>

      {summary.discount > 0 && (
        <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 py-1">
          <span className="flex items-center gap-2">
            Descuento aplicado
            <span className="bg-red-600 text-white text-xs px-2 py-0.5 rounded-md leading-none">
              {summary.discountPercent}%
            </span>
          </span>
          <span className="text-red-600 font-bold">
            -${summary.discount.toLocaleString('es-CO')}
          </span>
        </div>
      )}

      {/* Solo una vez que el cupón fue validado (ver useDiscountCode /
          evaluate_discount_code) — nunca un -X% ficticio. La verificación
          autoritativa vuelve a correr en prepare_wompi_payment al pagar. */}
      {summary.discountCodeAmount > 0 && (
        <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 py-1">
          <span className="flex items-center gap-2">
            Cupón {summary.discountCodeApplied}
            {summary.discountCodePercent > 0 && (
              <span className="bg-red-600 text-white text-xs px-2 py-0.5 rounded-md leading-none">
                {summary.discountCodePercent}%
              </span>
            )}
          </span>
          <span className="text-red-600 font-bold">
            -${summary.discountCodeAmount.toLocaleString('es-CO')}
          </span>
        </div>
      )}

      <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 py-1">
        <span>Envío</span>
        {summary.freeShipping ? (
          <span className="uppercase text-red-600 font-semibold">Envío gratis</span>
        ) : summary.shippingCost === null ? (
          <span>Por calcular</span>
        ) : (
          <span className="font-bold">${summary.shippingCost.toLocaleString('es-CO')}</span>
        )}
      </div>

      <div className="flex items-center justify-between text-base font-bold border-t border-gray-200 dark:border-gray-800 mt-4 pt-4">
        <span>Total</span>
        <span>${summary.total.toLocaleString('es-CO')}</span>
      </div>

      <DiscountCodeField state={discountCode} email={customerEmail} />
    </div>
  )
}
