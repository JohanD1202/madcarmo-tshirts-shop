import type { TshirtVariant, VariantAvailability } from '@/types/database'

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
  availabilityByVariantId: Map<string, VariantAvailability>
): boolean {
  if (variants.length === 0) return false

  return variants.every((variant) => availabilityByVariantId.get(variant.id)?.is_out_of_stock === true)
}

// Mismo criterio que isProductFullyOutOfStock, pero acotado a un color: un
// color se considera agotado cuando NINGUNA de sus tallas está realmente
// disponible para comprar (ni visible en catálogo -- variant.available --
// ni con unidades reales cuando está gestionada, mismo chequeo que
// isSizeAvailable en ProductPurchasePanel.tsx). Una talla no gestionada
// (ausente de availabilityByVariantId) SÍ cuenta como disponible para este
// color, igual que en el resto del sistema de stock ("sin fila = ilimitado").
// Un color sin ninguna variante (no debería ocurrir, colors siempre viene de
// variants) tampoco se considera agotado -- nada que mostrar como agotado.
export function isColorOutOfStock(
  variants: TshirtVariant[],
  color: string,
  availabilityByVariantId: Map<string, VariantAvailability>
): boolean {
  const colorVariants = variants.filter((variant) => variant.color === color)
  if (colorVariants.length === 0) return false

  return colorVariants.every(
    (variant) => !variant.available || availabilityByVariantId.get(variant.id)?.is_out_of_stock === true
  )
}
