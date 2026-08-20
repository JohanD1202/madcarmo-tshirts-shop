import type { TshirtVariant, TshirtVariantAvailability } from '@/types/database'

// Producto completamente agotado (Fase 3, ver especificación sección 6):
// TODAS sus variantes deben estar GESTIONADAS Y sin unidades — una sola
// variante no gestionada (ausente de availabilityByVariantId, ver Fase 1
// "sin fila = disponibilidad ilimitada") o con unidades reales ya evita
// este estado ("producto parcialmente disponible"). `variants.length > 0`
// evita el caso vacío (un producto sin ninguna variante no tiene sentido
// marcarlo "agotado" — no hay nada que mostrar como disponible ni como
// agotado). Extraído de ProductPurchasePanel.tsx para poder probarse sin
// renderizar el componente (este proyecto no tiene infraestructura de
// testing de componentes — ver lib/cart/cart_utils.ts para el mismo
// criterio de "la lógica vive en una función pura, el componente solo la
// consume").
export function isProductFullyOutOfStock(
  variants: TshirtVariant[],
  availabilityByVariantId: Map<string, TshirtVariantAvailability>
): boolean {
  if (variants.length === 0) return false

  return variants.every((variant) => availabilityByVariantId.get(variant.id)?.is_out_of_stock === true)
}
