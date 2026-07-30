import type { Promotion } from '@/types/database'

// Compartido por TshirtPromotionsPanel (CRUD individual) y
// BulkPromotionsPicker (Carga Masiva) para no duplicar el formato de
// descuento mostrado junto a cada promoción.
export function formatDiscount(promotion: Pick<Promotion, 'discount_type' | 'discount_value'>): string {
  if (promotion.discount_type === 'free_shipping') return 'Envío gratis'
  if (promotion.discount_type === 'percentage') return `${promotion.discount_value}%`
  return `$${promotion.discount_value.toLocaleString('es-CO')}`
}
