import type { Promotion, PromotionDiscountType } from '@/types/database'

export type DiscountedPrice = {
  finalPrice: number
  originalPrice: number
  hasDiscount: boolean
  // Tipo/valor crudo de la promoción que redujo el precio (la de menor
  // finalPrice entre las que sí reducen precio). null si hasDiscount es
  // false. Permite a la UI decidir cómo mostrar el badge (ej. "15%" para
  // 'percentage') sin parsear discountLabel como texto.
  discountType: PromotionDiscountType | null
  discountValue: number | null
  discountLabel: string | null
  freeShipping: boolean
}

// Etiqueta corta de un descuento ("20% OFF", "$10.000 OFF", "Envío gratis").
// Exportada para que el aviso de "producto ya en otra promoción" del editor
// de Promociones muestre exactamente el mismo texto que el badge de la
// tienda — sin una segunda forma de nombrar los descuentos.
export function formatDiscountLabel(promotion: Pick<Promotion, 'discount_type' | 'discount_value'>): string {
  if (promotion.discount_type === 'free_shipping') return 'Envío gratis'
  if (promotion.discount_type === 'percentage') return `${promotion.discount_value}% OFF`
  return `$${promotion.discount_value.toLocaleString('es-CO')} OFF`
}

function applyDiscount(price: number, promotion: Promotion): number {
  if (promotion.discount_type === 'percentage') {
    return Math.max(0, price - (price * promotion.discount_value) / 100)
  }
  if (promotion.discount_type === 'fixed_amount') {
    return Math.max(0, price - promotion.discount_value)
  }
  return price
}

// Calcula el precio a mostrar a partir del precio base y las promociones
// vigentes de un producto (directas o heredadas de su categoría). No
// persiste ningún precio: se recalcula en cada request a partir de
// `price` + `promotions`. `free_shipping` nunca reduce el precio — solo
// activa el badge correspondiente — y si hay varias promociones que sí
// reducen precio, se elige la que resulte en el precio final más bajo.
export function computeDiscountedPrice(price: number, promotions: Promotion[]): DiscountedPrice {
  const freeShipping = promotions.some((p) => p.discount_type === 'free_shipping')
  const priceReducing = promotions.filter((p) => p.discount_type !== 'free_shipping')

  if (priceReducing.length === 0) {
    return {
      finalPrice: price,
      originalPrice: price,
      hasDiscount: false,
      discountType: null,
      discountValue: null,
      discountLabel: null,
      freeShipping,
    }
  }

  const best = priceReducing.reduce((lowest, current) =>
    applyDiscount(price, current) < applyDiscount(price, lowest) ? current : lowest
  )

  return {
    finalPrice: applyDiscount(price, best),
    originalPrice: price,
    hasDiscount: true,
    discountType: best.discount_type,
    discountValue: best.discount_value,
    discountLabel: formatDiscountLabel(best),
    freeShipping,
  }
}
