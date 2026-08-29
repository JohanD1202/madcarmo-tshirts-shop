import { getTshirt } from '@/lib/services/tshirts_service'
import { getCap } from '@/lib/services/caps_service'
import { getCombo } from '@/lib/services/combos_service'
import { getActivePromotionsForProducts, getActivePromotionsForCaps, getActivePromotionsForCombos } from '@/lib/services/promotions_service'
import { getVariantAvailability, getComboAvailability } from '@/lib/services/stock_availability_service'
import { computeDiscountedPrice } from '@/lib/pricing/promotion_pricing'
import { DEFAULT_VARIANT_STOCK } from '@/lib/cart/cart_constants'
import type { CartItem } from '@/types/cart'

// ============================================================
// Capa de enriquecimiento del carrito server-side (Fase 2) — SOLO servidor.
// ============================================================
// cart_get() devuelve líneas MÍNIMAS (product_type, product_id, variant_id,
// size, quantity). Esta capa las transforma en el modelo CartItem que ya
// consume toda la UI, resolviendo nombre / imagen / slug / referencia /
// color / precio / envío gratis / stock EXCLUSIVAMENTE desde la base de
// datos — nunca desde datos enviados por el cliente.
//
// Modelo de precios (auditado contra las fichas públicas de producto):
//   * tshirt -> computeDiscountedPrice(price, promociones vigentes)
//               (directas o heredadas de categoría/etiqueta/género).
//   * cap    -> computeDiscountedPrice(price, promociones vigentes)
//               (targets cap_id directos + applies_to_all_caps; sin herencia
//               por colección/etiqueta/género — mismo criterio que la ficha
//               pública app/gorras/[slug]/page.tsx).
//   * combo  -> computeDiscountedPrice(price, promociones vigentes)
//               (targets combo_id directos vía getActivePromotionsForCombos;
//               SIN herencia por colección/etiqueta/género ni bandera "todas"
//               — así lo define el modelo de datos para Combos, mismo criterio
//               que la ficha pública app/combos/[slug]/page.tsx).
//   prepare_wompi_payment vuelve a resolver el precio de forma autoritativa
//   al cobrar — esto es para mostrar el carrito, no para cobrar.
//
// Una línea cuyo producto o variante ya no existe se DESCARTA del resultado
// (la fila en cart_items queda; una fase posterior la limpiará). El
// checkout hace la misma resolución server-side, así que nunca cobra por
// una línea inválida.

const PLACEHOLDER_IMAGE = '/images/placeholder-product.png'

export type ServerCartLine = {
  productType: 'tshirt' | 'cap' | 'combo'
  productId: string
  variantId: string | null
  size: string | null
  quantity: number
}

function lineKey(pt: string, pid: string, vid: string | null, size: string | null): string {
  return `${pt}::${pid}::${vid ?? ''}::${size ?? ''}`
}

export async function enrichCartLines(lines: ServerCartLine[]): Promise<CartItem[]> {
  if (lines.length === 0) return []

  const [tshirtItems, capItems, comboItems] = await Promise.all([
    enrichTshirtLines(lines.filter((l) => l.productType === 'tshirt')),
    enrichCapLines(lines.filter((l) => l.productType === 'cap')),
    enrichComboLines(lines.filter((l) => l.productType === 'combo')),
  ])

  // Preserva el orden que devolvió cart_get (línea más reciente primero).
  const byKey = new Map<string, CartItem>()
  for (const item of [...tshirtItems, ...capItems, ...comboItems]) {
    byKey.set(lineKey(item.productType, item.productId, item.variantId, item.size), item)
  }
  return lines
    .map((l) => byKey.get(lineKey(l.productType, l.productId, l.variantId, l.size)))
    .filter((x): x is CartItem => x != null)
}

async function enrichTshirtLines(lines: ServerCartLine[]): Promise<CartItem[]> {
  if (lines.length === 0) return []

  const ids = Array.from(new Set(lines.map((l) => l.productId)))
  const loaded = await Promise.all(ids.map((id) => getTshirt(id)))
  const byId = new Map<string, NonNullable<(typeof loaded)[number]>>()
  for (const t of loaded) if (t) byId.set(t.id, t)

  const promoInput = Array.from(byId.values()).map((t) => ({
    id: t.id,
    categoryIds: t.categories.map((c) => c.id),
    tagIds: t.tags.map((tag) => tag.id),
    genderIds: t.genders.map((g) => g.id),
  }))
  const promosByProduct = await getActivePromotionsForProducts(promoInput)

  const variantIds = lines.map((l) => l.variantId).filter((v): v is string => v != null)
  const availability = await getVariantAvailability(variantIds, [])

  const out: CartItem[] = []
  for (const l of lines) {
    const tshirt = byId.get(l.productId)
    if (!tshirt) continue
    const variant = (tshirt.tshirt_variants ?? []).find((v) => v.id === l.variantId)
    if (!variant) continue

    const pricing = computeDiscountedPrice(tshirt.price, promosByProduct.get(tshirt.id) ?? [])
    const avail = l.variantId ? availability.get(l.variantId) : undefined

    out.push({
      productType: 'tshirt',
      productId: tshirt.id,
      variantId: variant.id,
      name: tshirt.name,
      reference: tshirt.reference,
      slug: tshirt.slug,
      color: variant.color,
      size: (l.size ?? variant.size) as CartItem['size'],
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image: tshirt.image?.[0]?.url ?? PLACEHOLDER_IMAGE,
      quantity: l.quantity,
      stock: avail?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: avail?.is_low_stock,
    })
  }
  return out
}

async function enrichCapLines(lines: ServerCartLine[]): Promise<CartItem[]> {
  if (lines.length === 0) return []

  const ids = Array.from(new Set(lines.map((l) => l.productId)))
  const loaded = await Promise.all(ids.map((id) => getCap(id)))
  const byId = new Map<string, NonNullable<(typeof loaded)[number]>>()
  for (const c of loaded) if (c) byId.set(c.id, c)

  const promosByCap = await getActivePromotionsForCaps(Array.from(byId.keys()))

  const variantIds = lines.map((l) => l.variantId).filter((v): v is string => v != null)
  const availability = await getVariantAvailability([], variantIds)

  const out: CartItem[] = []
  for (const l of lines) {
    const cap = byId.get(l.productId)
    if (!cap) continue
    const variant = (cap.cap_variants ?? []).find((v) => v.id === l.variantId)
    if (!variant) continue

    const pricing = computeDiscountedPrice(cap.price, promosByCap.get(cap.id) ?? [])
    const avail = l.variantId ? availability.get(l.variantId) : undefined

    out.push({
      productType: 'cap',
      productId: cap.id,
      variantId: variant.id,
      name: cap.name,
      reference: cap.reference,
      slug: cap.slug,
      color: cap.color,
      size: (l.size ?? variant.size) as CartItem['size'],
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image: cap.cap_images?.[0]?.url ?? PLACEHOLDER_IMAGE,
      quantity: l.quantity,
      stock: avail?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: avail?.is_low_stock,
    })
  }
  return out
}

async function enrichComboLines(lines: ServerCartLine[]): Promise<CartItem[]> {
  if (lines.length === 0) return []

  const ids = Array.from(new Set(lines.map((l) => l.productId)))
  const loaded = await Promise.all(ids.map((id) => getCombo(id)))
  const byId = new Map<string, NonNullable<(typeof loaded)[number]>>()
  for (const c of loaded) if (c) byId.set(c.id, c)

  const [availByCombo, promosByCombo] = await Promise.all([
    getComboAvailability(Array.from(byId.keys())),
    getActivePromotionsForCombos(Array.from(byId.keys())),
  ])

  const out: CartItem[] = []
  for (const l of lines) {
    const combo = byId.get(l.productId)
    if (!combo) continue

    // Convención del carrito: para un combo, variant_id = combo.id
    // (ver types/cart.ts) — la talla desambigua la línea.
    const sizeAvail = l.size ? availByCombo.get(combo.id)?.get(l.size) : undefined
    const pricing = computeDiscountedPrice(combo.price, promosByCombo.get(combo.id) ?? [])

    out.push({
      productType: 'combo',
      productId: combo.id,
      variantId: combo.id,
      name: combo.name,
      reference: combo.reference,
      slug: combo.slug,
      color: '',
      size: (l.size ?? '') as CartItem['size'],
      price: pricing.finalPrice,
      originalPrice: pricing.originalPrice,
      freeShipping: pricing.freeShipping,
      image: combo.combo_images?.[0]?.url ?? PLACEHOLDER_IMAGE,
      quantity: l.quantity,
      stock: sizeAvail?.available ?? DEFAULT_VARIANT_STOCK,
      lowStock: sizeAvail?.is_low_stock,
    })
  }
  return out
}
