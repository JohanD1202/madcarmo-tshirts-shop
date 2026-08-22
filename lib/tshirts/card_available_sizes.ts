import { compareSizes } from '@/lib/constants/size_order'
import { isVariantPurchasable } from '@/lib/stock/quantity_limit'

// Qué tallas se muestran en el hover "Agregar al Carrito" de una tarjeta de
// producto — únicamente las que se pueden comprar AHORA MISMO
// (isVariantPurchasable ya resuelve "visible en catálogo + inventario > 0,
// o no gestionada = ilimitada", ver lib/stock/quantity_limit.ts; nunca se
// reimplementa ese umbral acá). Exclusivo del hover de la tarjeta — el
// detalle de producto (ProductPurchasePanel.tsx) sigue mostrando TODAS las
// tallas, agotadas incluidas, sin pasar por esta función. Siempre en orden
// SIZE_ORDER (XS→S→M→L→XL→XXL), nunca alfabético.
export function pickCardAvailableSizes<T extends { size: string; available: boolean; id: string }>(
  variants: T[],
  availabilityByVariantId?: Map<string, { is_out_of_stock: boolean }>
): T[] {
  return variants
    .filter((v) => isVariantPurchasable(v.available, availabilityByVariantId?.get(v.id)))
    .sort((a, b) => compareSizes(a.size, b.size))
}
