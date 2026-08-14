import type { CheckoutSummary } from '@/types/checkout'

type CheckoutTotalsProps = {
  summary: CheckoutSummary
}

export default function CheckoutTotals({ summary }: CheckoutTotalsProps) {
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

      {/* Solo cuando el servidor ya confirmó elegibilidad real (ver
          getNewsletterCheckoutBenefitAction) — nunca un -X% ficticio para
          alguien que no cumple las condiciones (requisito 26). */}
      {summary.newsletterDiscount > 0 && (
        <div className="flex items-center justify-between text-gray-600 dark:text-gray-400 py-1">
          <span className="flex items-center gap-2">
            Descuento Newsletter
            <span className="bg-red-600 text-white text-xs px-2 py-0.5 rounded-md leading-none">
              {summary.newsletterDiscountPercent}%
            </span>
          </span>
          <span className="text-red-600 font-bold">
            -${summary.newsletterDiscount.toLocaleString('es-CO')}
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
    </div>
  )
}
