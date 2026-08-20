'use server'

import { getVariantAvailability } from '@/lib/services/stock_availability_service'
import type { VariantAvailability } from '@/types/database'

// Puente para client components (CartProvider, PaymentMethodStep) que
// necesitan refrescar disponibilidad después del primer render server-side
// — el detalle de producto en sí la recibe como prop (ver
// app/producto/[slug]/page.tsx / app/gorras/[slug]/page.tsx), sin pasar
// por acá. Sin requireAdmin: es lectura pública, mismas RPC que ya están
// otorgadas a anon+authenticated. Devuelve un arreglo (no un Map) porque
// es lo que cruza limpio el límite de serialización de una Server Action.
export async function getVariantAvailabilityAction(
  tshirtVariantIds: string[],
  capVariantIds: string[] = []
): Promise<VariantAvailability[]> {
  if (tshirtVariantIds.length === 0 && capVariantIds.length === 0) return []

  const availabilityByVariant = await getVariantAvailability(tshirtVariantIds, capVariantIds)
  return Array.from(availabilityByVariant.values())
}
