// Corrección "límite de cantidad de gorras" (ver CapCard.tsx/
// CapPurchasePanel.tsx): extraído a función pura para poder probarse sin
// renderizar un componente (este proyecto no tiene infraestructura de
// testing de componentes — mismo criterio que
// lib/tshirts/product_stock_status.ts). Reutilizado tal cual por
// ProductPurchasePanel-equivalentes de cualquier tipo de producto con
// inventario real (tshirt, cap) — nunca reimplementado por separado.

// Tope de QuantitySelector/ProductCardQuantityControl para una variante:
// undefined = no gestionada (sin dato de disponibilidad todavía, o nunca
// tuvo fila en tshirt_variant_stock/cap_variant_stock) = sin tope real,
// el llamador debe dejar el default de QuantitySelector (999). Con
// disponibilidad, el tope es siempre >= 1: una variante con available=0
// nunca debería llegar hasta acá (isVariantPurchasable ya la bloquea
// antes), pero Math.max(...,1) evita que QuantitySelector reciba un
// max=0 inválido si de todas formas se invoca.
export function computeQuantityMax(availability?: { available: number } | null): number | undefined {
  if (!availability) return undefined
  return Math.max(availability.available, 1)
}

// Puede agregarse al carrito: la variante debe estar visible en catálogo
// (`baseAvailable`, ver TshirtVariant.available/CapVariant.available — el
// booleano de siempre, visibilidad, no cantidad) Y, si está gestionada
// (con datos reales de stock), no debe estar agotada. Una variante no
// gestionada (`availability` undefined/null) pasa la segunda condición
// automáticamente — mismo criterio "sin fila = disponibilidad ilimitada"
// que ya usa reserve_tshirt_variant_stock/reserve_cap_variant_stock en
// Postgres.
export function isVariantPurchasable(baseAvailable: boolean, availability?: { is_out_of_stock: boolean } | null): boolean {
  if (!baseAvailable) return false
  return availability?.is_out_of_stock !== true
}
