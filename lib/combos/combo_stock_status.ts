import type { ComboAvailability } from '@/types/database'

// Mismo sentinel que ya usa ComboPurchasePanel.tsx/ComboCard.tsx en el
// cliente y get_combo_availability en el servidor (ver
// 20260913010000_combo_derived_stock_availability.sql) para "este combo no
// incluye ninguna camiseta, no hay talla que elegir" — un único valor de
// disponibilidad para todo el combo.
export const UNIVERSAL_COMBO_SIZE = 'U'

// Claves reales a consultar en el mapa de disponibilidad de un Combo: sus
// tallas (combo.sizes) o, si viene vacío (combo sin camisetas), el sentinel
// universal — get_combo_availability siempre devuelve exactamente estas
// mismas claves, nunca más ni menos.
export function comboSizeKeys(sizes: string[]): string[] {
  return sizes.length > 0 ? sizes : [UNIVERSAL_COMBO_SIZE]
}

// Una talla de Combo está disponible salvo que su fila venga explícitamente
// marcada is_out_of_stock=true — una talla ausente del mapa (no debería
// ocurrir, get_combo_availability siempre devuelve una fila por cada talla
// consultada) se trata como disponible por el mismo criterio "sin dato =
// sin restricción real" que ya usa el resto del sistema de stock.
export function isComboSizeAvailable(availabilityBySize: Map<string, ComboAvailability>, size: string): boolean {
  return availabilityBySize.get(size)?.is_out_of_stock !== true
}

// Combo completamente agotado: TODAS sus tallas (o el único sentinel
// universal si no tiene camisetas) están marcadas is_out_of_stock=true.
// Extraído a función pura para poder probarse sin renderizar
// ComboPurchasePanel.tsx (este proyecto no tiene infraestructura de testing
// de componentes — mismo criterio que isProductFullyOutOfStock en
// lib/tshirts/product_stock_status.ts).
export function isComboFullyOutOfStock(sizes: string[], availabilityBySize: Map<string, ComboAvailability>): boolean {
  return comboSizeKeys(sizes).every((size) => availabilityBySize.get(size)?.is_out_of_stock === true)
}

// ============================================================
// Listado (/combos) y Favoritos: disponibilidad resuelta EN LOTE para
// varios Combos a la vez (ver ComboGrid.tsx) — a diferencia del detalle
// (ComboPurchasePanel.tsx, un único combo ya confirmado que existe y fue
// consultado), acá cada tarjeta recibe `availabilityBySize` como
// `Map<string, ComboAvailability> | undefined`: `undefined` significa que
// la consulta en lote no devolvió NADA para este combo_id en particular
// (falló, o el id no vino en el resultado) — nunca se interpreta como
// "ilimitado" (a diferencia del contrato de ProductCard/CapCard para
// variantes no gestionadas), SIEMPRE se trata como agotado. Es la única
// forma de garantizar el requisito de negocio "nunca mostrar un Combo como
// disponible por falta de datos reales".
// ============================================================

// true si hay datos reales de disponibilidad para este combo (la consulta
// en lote sí devolvió algo para su id). Type guard: tras este chequeo,
// TypeScript ya sabe que availabilityBySize no es undefined.
export function hasComboAvailabilityData(
  availabilityBySize: Map<string, ComboAvailability> | undefined
): availabilityBySize is Map<string, ComboAvailability> {
  return availabilityBySize !== undefined
}

// Combo completamente agotado para el listado/Favoritos: agotado real (ver
// isComboFullyOutOfStock) O sin ningún dato de disponibilidad — nunca se
// asume "disponible" solo porque falten datos.
export function isComboUnavailableInGrid(
  sizes: string[],
  availabilityBySize: Map<string, ComboAvailability> | undefined
): boolean {
  if (!hasComboAvailabilityData(availabilityBySize)) return true
  return isComboFullyOutOfStock(sizes, availabilityBySize)
}

// Primera talla realmente disponible para preseleccionar en una tarjeta
// (ComboCard) — nunca elige una talla agotada, y nunca elige ninguna si no
// hay datos de disponibilidad para este combo (ver contrato de arriba).
// `null` = no hay ninguna talla que se pueda ofrecer para agregar al
// carrito desde la tarjeta (el llamador debe ocultar esos controles, mismo
// criterio que ya usa ProductCard.tsx con pickDefaultSize cuando ninguna
// variante está disponible).
export function pickDefaultAvailableComboSize(
  sizes: string[],
  availabilityBySize: Map<string, ComboAvailability> | undefined
): string | null {
  if (!hasComboAvailabilityData(availabilityBySize)) return null
  return comboSizeKeys(sizes).find((size) => isComboSizeAvailable(availabilityBySize, size)) ?? null
}

// Adapta una fila de ComboAvailability al contrato que espera
// computeQuantityMax (lib/stock/quantity_limit.ts): `available` no puede
// ser null ahí. available=null en ComboAvailability significa "sin límite
// conocido" (ningún componente gestionado todavía) — se traduce a
// `undefined`, el mismo contrato "no gestionada = sin tope real" que ya usa
// esa función para variantes de tshirt/cap.
export function comboAvailabilityForQuantityMax(
  availability: ComboAvailability | undefined
): { available: number } | undefined {
  return availability && availability.available !== null ? { available: availability.available } : undefined
}
