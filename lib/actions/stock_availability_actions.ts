'use server'

import { getVariantAvailability, getComboAvailability } from '@/lib/services/stock_availability_service'
import { getComboCompositions } from '@/lib/services/combos_service'
import type { VariantAvailability, ComboAvailability, AdminOrderItemCombo } from '@/types/database'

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

// Mismo puente que getVariantAvailabilityAction, para Combos (ver
// get_combo_availability / getComboAvailability en
// stock_availability_service.ts) — usado por CartProvider para refrescar
// líneas de combo del carrito tras el primer render. Devuelve un arreglo
// plano (una fila por combo_id + talla, aplanando el Map<combo,
// Map<size,...>> que devuelve el servicio) por el mismo motivo que arriba:
// es lo que cruza limpio el límite de serialización de una Server Action.
export async function getComboAvailabilityAction(comboIds: string[]): Promise<ComboAvailability[]> {
  if (comboIds.length === 0) return []

  const availabilityByCombo = await getComboAvailability(comboIds)
  return Array.from(availabilityByCombo.values()).flatMap((bySize) => Array.from(bySize.values()))
}

// Puente para el drawer del carrito y el checkout (CartItemRow.tsx /
// CheckoutSummaryItem.tsx, vía CartProvider — ver contexts/CartContext.tsx),
// que necesitan mostrar qué camisetas/gorras incluye cada Combo ya agregado
// al carrito — mismo dato/mapeo que ya resuelve orders_service.ts
// (resolveOrderComboDetails) para Admin → Pedidos y /rastrear-pedido, vía
// getComboComposition/getComboCompositions (combos_service.ts): nunca un
// segundo mapeo. Resuelve TODOS los combos distintos del carrito en una
// sola invocación (compartida por el drawer y el checkout, que muestran el
// mismo carrito a la vez) en vez de una invocación por línea de combo. Sin
// requireAdmin: es la misma información ya pública en la ficha del propio
// Combo (ver app/combos/[slug]/page.tsx). Devuelve un arreglo (no un Map)
// por el mismo motivo que getVariantAvailabilityAction/getComboAvailabilityAction:
// es lo que cruza limpio el límite de serialización de una Server Action.
export async function getComboCompositionsAction(
  comboIds: string[]
): Promise<{ comboId: string; composition: AdminOrderItemCombo | null }[]> {
  if (comboIds.length === 0) return []

  const compositionsById = await getComboCompositions(comboIds)
  return Array.from(compositionsById.entries()).map(([comboId, composition]) => ({ comboId, composition }))
}
