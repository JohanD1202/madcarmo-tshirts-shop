import type { CapSize, Size } from './database'

export type CartItem = {
  // Qué tabla de producto originó esta línea (tshirt, cap o combo) —
  // determina contra qué se resuelve el precio real en prepare_wompi_payment
  // (ver 20260828000005_checkout_support_cap_product_type.sql y
  // <fecha>_checkout_support_combo_product_type.sql). Junto con
  // productId + variantId identifica la línea de forma única (dos productos
  // distintos podrían compartir un id casual entre tablas si algún día se
  // reciclaran UUIDs, aunque en la práctica uuid_generate_v4() lo hace
  // irrelevante — se incluye igual por claridad, no por necesidad real).
  productType: 'tshirt' | 'cap' | 'combo'
  productId: string
  // Para 'combo': no existe tabla de variantes (un Combo no tiene color, y
  // sus tallas — combo.sizes — son planas, no filas con id propio), así que
  // acá siempre va el propio combo.id. Como distintas tallas del mismo
  // Combo comparten entonces el mismo variantId, `size` pasa a ser también
  // parte de la identidad de la línea (ver isSameLine en cart_utils.ts) —
  // para tshirt/cap eso es un no-op porque su variantId ya determina la
  // talla unívocamente.
  variantId: string
  name: string
  // Referencia MDC-xxxx/MDCG-xxxx del producto (ver tshirt.reference /
  // cap.reference) — opcional porque carritos guardados en localStorage
  // antes de este campo no la tienen; donde se muestra siempre se guarda
  // tras comprobar que existe.
  reference?: string
  // Slug del producto (tshirt.slug / cap.slug / combo.slug) — arma el link
  // al detalle desde el drawer del carrito (/producto/{slug}, /gorras/{slug}
  // o /combos/{slug} según productType, ver CartItemRow.tsx). Opcional por
  // el mismo motivo que `reference`: carritos guardados en localStorage
  // antes de este campo no lo tienen, y sin slug esa fila simplemente no se
  // vuelve clickeable.
  slug?: string
  // '' para 'combo' (no tiene color) — VariantDisplay.tsx ya omite la fila
  // de color cuando viene vacío, sin necesitar un caso especial acá.
  color: string
  size: Size | CapSize
  // Precio final ya con descuento aplicado (el que efectivamente se cobra).
  price: number
  // Precio antes de descuento, capturado al agregar al carrito (misma
  // promoción vigente que ya calculó `price` — ver computeDiscountedPrice).
  // Igual a `price` cuando el producto no tenía descuento vigente.
  originalPrice: number
  // Si el producto tenía una promoción de envío gratis vigente al agregarlo.
  freeShipping: boolean
  image: string
  quantity: number
  stock: number
  // Disponibilidad real (Fase 3, ver stock_availability_service.ts) para
  // variantes de camiseta/gorra gestionadas, o para una talla de Combo
  // (get_combo_availability, ver lib/combos/combo_stock_status.ts): true
  // si `stock` ya refleja un available bajo el umbral configurado en
  // Admin -> Stock. undefined hasta el primer refresco de CartProvider, y
  // siempre undefined para líneas NO gestionadas (mismo criterio que
  // `stock`, que en esos casos sigue siendo DEFAULT_VARIANT_STOCK, no un
  // límite real) — nunca se reimplementa el umbral en el cliente, solo se
  // refleja la bandera que ya calculó Postgres.
  lowStock?: boolean
}

export type CartTotals = {
  itemCount: number
  // Suma de price * qty (ya con descuento aplicado).
  subtotal: number
  // Suma de originalPrice * qty, antes de descuento.
  originalSubtotal: number
  // originalSubtotal - subtotal.
  discount: number
  // % efectivo de descuento sobre originalSubtotal (0 si no hay descuento).
  discountPercent: number
  // true si algún item tiene una promoción de envío gratis vigente, O si
  // `subtotal` alcanza FREE_SHIPPING_THRESHOLD (ver computeCartTotals en
  // cart_utils.ts) — única fuente de verdad, no lo recalcules en otro lugar.
  freeShipping: boolean
  total: number
}
