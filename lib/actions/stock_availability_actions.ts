'use server'

import { getTshirtVariantAvailability } from '@/lib/services/stock_availability_service'
import type { TshirtVariantAvailability } from '@/types/database'

// Puente para client components (CartProvider, PaymentMethodStep) que
// necesitan refrescar disponibilidad después del primer render server-side
// — el detalle de producto en sí la recibe como prop (ver
// app/producto/[slug]/page.tsx), sin pasar por acá. Sin requireAdmin: es
// lectura pública, misma RPC que ya está otorgada a anon+authenticated.
// Devuelve un arreglo (no un Map) porque es lo que cruza limpio el límite
// de serialización de una Server Action.
export async function getTshirtVariantAvailabilityAction(variantIds: string[]): Promise<TshirtVariantAvailability[]> {
  if (variantIds.length === 0) return []

  const availabilityByVariant = await getTshirtVariantAvailability(variantIds)
  return Array.from(availabilityByVariant.values())
}
