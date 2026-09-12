import type { CartItem } from '@/types/cart'
import { hasAnalyticsConsent } from '@/lib/consent/consent_store'

// Único punto del proyecto que empuja eventos de ecommerce al dataLayer de
// GTM (GTM-TK7GGQMH, ya publicado — ver components/analytics/GoogleTagManager.tsx)
// — nadie más arma un objeto `ecommerce` a mano. Cubre los 6 eventos
// client-side de la medición GA4 (view_item / add_to_cart / view_cart /
// begin_checkout / view_item_list / view_promotion); `purchase` es
// exclusivamente server-side (Measurement Protocol, ver
// lib/analytics/ga4_purchase_event.ts) y nunca pasa por acá.
//
// CONSENTIMIENTO: sin consentimiento explícito de analítica
// (hasAnalyticsConsent(), ver lib/consent/consent_store.ts) NINGÚN evento se
// empuja al dataLayer. Es una segunda barrera además del Consent Mode v2
// (que ya haría que GA4 no midiera): así tampoco queda rastro del evento en
// el dataLayer antes de que el visitante decida.
//
// SOLO NAVEGADOR: no se marca con 'use client' porque esto no es un
// componente (una directiva de módulo no aplicaría), pero cada función
// verifica `typeof window` antes de tocar nada — importarlo desde un
// Server Component no rompe, simplemente no hace nada.

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[]
  }
}

export type Ga4ProductType = 'tshirt' | 'cap' | 'combo'

// Contrato de item de GA4 — item_id es SIEMPRE la referencia comercial
// estable del producto (MDC-XXXX / MDCG-XXXX / referencia de Combo), NUNCA
// un UUID de variante: es lo único que sigue significando lo mismo si el
// catálogo cambia de variantes, y es lo que un humano reconoce en un
// reporte de GA4.
export type Ga4Item = {
  item_id: string
  item_name: string
  item_category: Ga4ProductType
  // Variante comercial ("Negro / M") cuando se conoce con certeza — NUNCA
  // se inventa: ausente cuando todavía no hay una selección real (ver
  // pushViewItem) o cuando el producto no tiene variante que mostrar
  // (Combo sin color).
  item_variant?: string
  price: number
  quantity: number
}

const CURRENCY = 'COP'

// `ecommerce: null` ANTES de cada evento: sin este reset, dataLayer.push
// hace merge por clave y un campo (ej. `items`) de un evento anterior puede
// filtrarse al siguiente si no se lo vuelve a especificar — patrón oficial
// de Google para GTM + GA4 ecommerce, no una preferencia de estilo.
//
// Punto ÚNICO de escritura al dataLayer para todos los eventos de ecommerce
// de este módulo: los 4 originales (vía pushEcommerceEvent, misma forma
// currency+value+items) y los que traen otra forma de `ecommerce`
// (view_item_list, view_promotion). Nunca lanza — un fallo acá jamás puede
// romper la UI que disparó el evento (un click de "agregar al carrito", un
// cambio de paso del checkout, el montaje de una grilla, etc.).
function pushDataLayerEvent(event: string, ecommerce: Record<string, unknown>): void {
  if (typeof window === 'undefined') return
  // Gate de consentimiento: sin 'granted' no se emite ningún evento de
  // ecommerce (view_item / add_to_cart / view_cart / begin_checkout /
  // view_item_list / view_promotion). No lanza ni avisa — simplemente no
  // hace nada, igual que en SSR.
  if (!hasAnalyticsConsent()) return

  try {
    window.dataLayer = window.dataLayer || []
    window.dataLayer.push({ ecommerce: null })
    window.dataLayer.push({ event, ecommerce })
  } catch (err) {
    console.warn(`[ga4] no se pudo enviar el evento "${event}" al dataLayer`, err)
  }
}

// view_item / add_to_cart / view_cart / begin_checkout — todos comparten la
// misma forma de `ecommerce`. SIN CAMBIO de comportamiento respecto a la
// versión anterior: delega en pushDataLayerEvent.
function pushEcommerceEvent(event: string, ecommerce: { currency: string; value: number; items: Ga4Item[] }): void {
  pushDataLayerEvent(event, ecommerce)
}

// Traduce una línea del carrito al contrato Ga4Item. `quantityOverride` es
// para add_to_cart, donde GA4 debe recibir la cantidad REALMENTE confirmada
// por el servidor, no la solicitada (ver lib/cart/cart_store.ts).
//
// item_id: `item.reference` es la referencia comercial ya resuelta
// server-side (ver ProductPurchasePanel/CapPurchasePanel/ComboPurchasePanel
// -> buildCartItem). Fallback a `productId` SOLO por líneas de carritos
// guardados antes de que `reference` existiera en CartItem (ver el
// comentario de ese campo en types/cart.ts) — nunca el caso normal.
export function cartItemToGa4Item(item: CartItem, quantityOverride?: number): Ga4Item {
  const variant = [item.color, item.size].filter((v) => v && v !== '').join(' / ')

  return {
    item_id: item.reference || item.productId,
    item_name: item.name,
    item_category: item.productType,
    ...(variant ? { item_variant: variant } : {}),
    price: item.price,
    quantity: quantityOverride ?? item.quantity,
  }
}

// view_item — ficha de producto. Un solo item, sin `quantity` real todavía
// (siempre 1: el visitante aún no eligió cantidad) y sin variante salvo que
// el caller la conozca con certeza (ver cada *PurchasePanel.tsx: gorras
// tienen una única variante fija, camisetas/combos con elección pendiente
// no la incluyen).
export function pushViewItem(item: Omit<Ga4Item, 'quantity'>): void {
  pushEcommerceEvent('view_item', {
    currency: CURRENCY,
    value: item.price,
    items: [{ ...item, quantity: 1 }],
  })
}

// add_to_cart — disparado únicamente por lib/cart/cart_store.ts, tras
// confirmación exitosa del servidor (ver ese archivo para el porqué).
export function pushAddToCart(item: Ga4Item): void {
  pushEcommerceEvent('add_to_cart', {
    currency: CURRENCY,
    value: item.price * item.quantity,
    items: [item],
  })
}

// view_cart / begin_checkout — mismo shape (todo el carrito + su total),
// disparados exclusivamente desde app/carrito/page.tsx.
export function pushViewCart(items: Ga4Item[], value: number): void {
  pushEcommerceEvent('view_cart', { currency: CURRENCY, value, items })
}

export function pushBeginCheckout(items: Ga4Item[], value: number): void {
  pushEcommerceEvent('begin_checkout', { currency: CURRENCY, value, items })
}

// ───────────────────────────────────────────────────────────────────────────
// view_item_list — exposición de una LISTA/grilla de productos (catálogo por
// género, /gorras, /combos, resultados de búsqueda, secciones del Home, Sale,
// recomendados, favoritos…). Cada superficie define su propio par estable
// { item_list_id, item_list_name } y arma los `items` a partir de los MISMOS
// datos que ya recibe la grilla — ver lib/analytics/ga4_product_list.ts.
// `index` es 0-based (posición en la lista) y `quantity: 1` es fijo: GA4 lo
// exige por item aunque en una lista no represente una cantidad real. Sin
// `currency`/`value`: no aplican a este evento.
export type Ga4ListItem = Ga4Item & { index: number }

export function pushViewItemList(list: { listId: string; listName: string; items: Ga4ListItem[] }): void {
  pushDataLayerEvent('view_item_list', {
    item_list_id: list.listId,
    item_list_name: list.listName,
    items: list.items,
  })
}

// view_promotion — exposición de una PROMOCIÓN/campaña como creative (hoy: el
// Hero de la campaña vigente en el Home). NO se dispara por el simple hecho
// de que un producto tenga descuento — eso es una lista de productos en Sale
// (view_item_list), no una promoción mostrada. Solo promotion_id /
// promotion_name son obligatorios; los demás campos se envían únicamente si
// el caller tiene un valor real para ellos (nunca inventado).
export type Ga4Promotion = {
  promotion_id: string
  promotion_name: string
  creative_name?: string
  creative_slot?: string
  location_id?: string
}

export function pushViewPromotion(promotion: Ga4Promotion): void {
  pushDataLayerEvent('view_promotion', { items: [promotion] })
}
