import type { createAdminClient } from '@/lib/supabase/admin'
import { createEcommerceProduct } from '@/lib/mailerlite/ecommerce_client'

// SOLO SERVIDOR. Helpers compartidos por los dos pipelines de recuperación
// hacia la MailerLite E-commerce API:
//   * lib/services/abandoned_cart_mailerlite_service.ts        (Pago Abandonado)
//   * lib/services/abandoned_persistent_cart_mailerlite_service.ts (Carrito Abandonado)
//
// Se extrajo acá para NO duplicar la sincronización perezosa de productos ni
// el armado de la etiqueta de variante entre ambos servicios. Trabaja sobre
// una forma NORMALIZADA (EcommerceSyncItem) — cada servicio mapea su propio
// modelo de línea (WompiCheckoutPayloadItem o CartItem) a esta forma.

export function siteUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000').replace(/\/+$/, '')
}

export type EcommerceSyncItem = {
  productType: 'tshirt' | 'cap' | 'combo'
  productId: string
  productName: string
  // Precio unitario en COP como entero (igual que en todo Madcarmo). Se
  // envía tal cual a MailerLite — NUNCA en centavos (a diferencia de Wompi).
  unitPrice: number
  imageUrl: string
  color?: string | null
  size?: string | null
}

// "Color · Talla" (o solo la talla para combos, que no tienen color).
export function variantLabel(item: EcommerceSyncItem): string {
  const parts = [item.color, item.size].map((p) => (p ?? '').toString().trim()).filter(Boolean)
  return parts.join(' · ')
}

// Resuelve el ecommerce_product_id de MailerLite para un producto de
// Madcarmo, creándolo (Products API) solo la primera vez y cacheando el
// mapeo en mailerlite_ecommerce_products (sync PEREZOSA). Idempotente ante
// una carrera entre dos barridos (re-lee al ganador).
export async function resolveMailerLiteProductId(
  admin: ReturnType<typeof createAdminClient>,
  item: EcommerceSyncItem,
  productUrl: string
): Promise<string> {
  const { data: existing } = await admin
    .from('mailerlite_ecommerce_products')
    .select('mailerlite_product_id')
    .eq('product_type', item.productType)
    .eq('product_id', item.productId)
    .maybeSingle()

  if (existing?.mailerlite_product_id) return existing.mailerlite_product_id

  const mailerliteProductId = await createEcommerceProduct({
    name: item.productName,
    price: item.unitPrice,
    url: productUrl,
    image: item.imageUrl,
  })

  const { error } = await admin.from('mailerlite_ecommerce_products').insert({
    product_type: item.productType,
    product_id: item.productId,
    mailerlite_product_id: mailerliteProductId,
  })

  if (error) {
    const { data: raced } = await admin
      .from('mailerlite_ecommerce_products')
      .select('mailerlite_product_id')
      .eq('product_type', item.productType)
      .eq('product_id', item.productId)
      .maybeSingle()
    if (raced?.mailerlite_product_id) return raced.mailerlite_product_id
  }

  return mailerliteProductId
}
