import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import type { Cap, Combo, Promotion, Tshirt } from '@/types/database'
import type { Ga4ListItem } from './ga4_dataclayer'

// Identidad estable de cada lista de productos del storefront que emite
// view_item_list (ver lib/analytics/ga4_dataclayer.ts -> pushViewItemList).
// `id` es un slug corto que NUNCA cambia (la clave con la que GA4/GTM agrupa
// la lista); `name` es el rótulo legible para los informes. Una lista nueva
// = una entrada más acá, nunca strings sueltos en los componentes.
export const GA4_PRODUCT_LISTS = {
  home_hombre: { id: 'home_hombre', name: 'Home — Hombre' },
  home_mujer: { id: 'home_mujer', name: 'Home — Mujer' },
  home_ninos: { id: 'home_ninos', name: 'Home — Niños' },
  home_unisex: { id: 'home_unisex', name: 'Home — Unisex' },
  home_sale: { id: 'home_sale', name: 'Home — Sale' },
  hombre: { id: 'hombre', name: 'Camisetas — Hombre' },
  mujer: { id: 'mujer', name: 'Camisetas — Mujer' },
  ninos: { id: 'ninos', name: 'Camisetas — Niños' },
  unisex: { id: 'unisex', name: 'Camisetas — Unisex' },
  buscar: { id: 'buscar', name: 'Resultados de búsqueda' },
  gorras: { id: 'gorras', name: 'Gorras' },
  combos: { id: 'combos', name: 'Combos' },
  sale_camisetas: { id: 'sale_camisetas', name: 'Sale — Camisetas' },
  sale_gorras: { id: 'sale_gorras', name: 'Sale — Gorras' },
  sale_combos: { id: 'sale_combos', name: 'Sale — Combos' },
  recomendados: { id: 'recomendados', name: 'Productos recomendados' },
  favoritos_camisetas: { id: 'favoritos_camisetas', name: 'Favoritos — Camisetas' },
  favoritos_gorras: { id: 'favoritos_gorras', name: 'Favoritos — Gorras' },
  favoritos_combos: { id: 'favoritos_combos', name: 'Favoritos — Combos' },
} as const

export type Ga4ProductListKey = keyof typeof GA4_PRODUCT_LISTS

// Precio final YA con la promoción vigente aplicada — mismo cálculo
// (computeDiscountedPrice) y mismos datos (`promotions`) que ya usa cada
// *Card para pintar el precio, así view_item_list coincide con lo que el
// usuario ve y con view_item / add_to_cart. No hay consulta nueva: el mapa
// de promociones ya llega a la grilla.
function finalPrice(base: number, promotions: Promotion[] | undefined): number {
  return computeDiscountedPrice(base, promotions ?? []).finalPrice
}

// item_id = referencia comercial estable (MDC-XXXX / MDCG-XXXX / ref. de
// Combo), mismo criterio que cartItemToGa4Item / view_item — nunca un UUID.
// index es 0-based; quantity siempre 1 (exigido por GA4 por item).
export function tshirtsToGa4ListItems(
  products: Tshirt[],
  promotionsByProduct?: Map<string, Promotion[]>,
): Ga4ListItem[] {
  return products.map((product, index) => ({
    item_id: product.reference || product.id,
    item_name: product.name,
    item_category: 'tshirt',
    price: finalPrice(product.price, promotionsByProduct?.get(product.id)),
    index,
    quantity: 1,
  }))
}

// Gorras: color y talla ('U') son fijos y conocidos con certeza — se incluye
// item_variant, igual criterio que CapPurchasePanel en view_item.
export function capsToGa4ListItems(
  caps: Cap[],
  promotionsByCap?: Map<string, Promotion[]>,
): Ga4ListItem[] {
  return caps.map((cap, index) => {
    const variant = [cap.color, cap.cap_variants[0]?.size].filter((v) => v && v !== '').join(' / ')
    return {
      item_id: cap.reference || cap.id,
      item_name: cap.name,
      item_category: 'cap',
      ...(variant ? { item_variant: variant } : {}),
      price: finalPrice(cap.price, promotionsByCap?.get(cap.id)),
      index,
      quantity: 1,
    }
  })
}

// Combos: sin item_variant (un Combo no tiene color y su talla, cuando
// aplica, aún no está elegida en una lista) — mismo criterio que
// ComboPurchasePanel en view_item.
export function combosToGa4ListItems(
  combos: Combo[],
  promotionsByCombo?: Map<string, Promotion[]>,
): Ga4ListItem[] {
  return combos.map((combo, index) => ({
    item_id: combo.reference || combo.id,
    item_name: combo.name,
    item_category: 'combo',
    price: finalPrice(combo.price, promotionsByCombo?.get(combo.id)),
    index,
    quantity: 1,
  }))
}
