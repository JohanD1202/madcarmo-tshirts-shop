import type { DiscountedPrice } from '@/lib/pricing/promotion_pricing'

type PriceDisplayProps = {
  pricing: DiscountedPrice
  size?: 'sm' | 'lg'
}

export default function PriceDisplay({ pricing, size = 'sm' }: PriceDisplayProps) {
  const { originalPrice, finalPrice, hasDiscount, discountType, discountValue, discountLabel, freeShipping } = pricing
  // Variante 'sm' (tarjetas de grilla): en celular baja a text-base para que
  // el precio + tachado + "Envío gratis" quepan en una tarjeta de 2 por
  // fila sin desbordar; sm+ vuelve a text-lg (sin cambio en tablet/escritorio).
  const priceClass = size === 'lg' ? 'text-2xl font-bold' : 'text-base sm:text-lg font-bold'

  const badgeText = discountType === 'percentage' ? `${discountValue}%` : discountLabel

  return (
    <div className="flex items-center gap-2 flex-wrap">
      {hasDiscount ? (
        <>
          {badgeText && (
            <span className={`bg-red-600 text-white ${priceClass} px-2.5 py-0.5 rounded-md leading-none`}>
              {badgeText}
            </span>
          )}
          <span className={`text-red-600 ${priceClass}`}>
            ${finalPrice.toLocaleString('es-CO')}
          </span>
          <span className={`text-gray-400 dark:text-gray-500 line-through ${priceClass}`}>
            ${originalPrice.toLocaleString('es-CO')}
          </span>
        </>
      ) : (
        <span className={`text-gray-800 dark:text-gray-200 ${priceClass}`}>
          ${finalPrice.toLocaleString('es-CO')}
        </span>
      )}

      {freeShipping && (
        <span className={`ml-auto uppercase text-red-600 ${priceClass}`}>
          Envío gratis
        </span>
      )}
    </div>
  )
}
