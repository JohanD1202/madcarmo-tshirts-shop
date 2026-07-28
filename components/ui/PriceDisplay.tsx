import type { DiscountedPrice } from '@/lib/pricing/promotion_pricing'

type PriceDisplayProps = {
  pricing: DiscountedPrice
  size?: 'sm' | 'lg'
}

export default function PriceDisplay({ pricing, size = 'sm' }: PriceDisplayProps) {
  const { originalPrice, finalPrice, hasDiscount, discountLabel, freeShipping } = pricing
  const priceClass = size === 'lg' ? 'text-2xl font-semibold' : 'text-lg font-medium'

  return (
    <div className="flex flex-col gap-1">
      {hasDiscount ? (
        <div className="flex items-center gap-2 flex-wrap">
          <span className="text-gray-400 line-through text-sm">
            ${originalPrice.toLocaleString('es-CO')}
          </span>
          <span className={`text-red-600 ${priceClass}`}>
            ${finalPrice.toLocaleString('es-CO')}
          </span>
          {discountLabel && (
            <span className="text-xs font-semibold text-red-600 bg-red-50 px-2 py-0.5 rounded-full">
              {discountLabel}
            </span>
          )}
        </div>
      ) : (
        <span className={`text-gray-800 ${priceClass}`}>
          ${finalPrice.toLocaleString('es-CO')}
        </span>
      )}

      {freeShipping && (
        <span className="text-xs font-medium text-green-700">
          🚚 Envío Gratis
        </span>
      )}
    </div>
  )
}
