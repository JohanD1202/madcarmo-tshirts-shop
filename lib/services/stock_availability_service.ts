import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type { VariantAvailability } from '@/types/database'

// Lectura pública de disponibilidad (Fase 3: camisetas; Fase 4A: gorras) —
// deliberadamente separado de lib/services/stock_service.ts, que es
// exclusivamente Admin (todas sus funciones asumen una sesión ya validada
// por requireAdmin() y leen/escriben tablas con RLS admin-only). Este
// archivo nunca importa nada de ese, ni al revés: reduce el riesgo de que
// un componente público termine importando por error una función
// admin-only.
//
// get_tshirt_variant_availability / get_cap_variant_availability son
// SECURITY DEFINER y están otorgadas a anon+authenticated (ver las
// migraciones) — funcionan igual para invitados y usuarios logueados, sin
// ninguna verificación de rol acá. Dos RPC separadas (mismo patrón de "una
// función por tipo de producto" que reserve_tshirt_variant_stock/
// reserve_cap_variant_stock), un único punto de entrada TS que las combina
// en un solo Map — así el detalle de camiseta pasa solo tshirtVariantIds,
// el de gorra solo capVariantIds, y el carrito (que puede tener ambos a la
// vez) pasa los dos arreglos en una sola llamada.
export async function getVariantAvailability(
  tshirtVariantIds: string[],
  capVariantIds: string[] = []
): Promise<Map<string, VariantAvailability>> {
  const results = new Map<string, VariantAvailability>()
  const uniqueTshirtIds = Array.from(new Set(tshirtVariantIds))
  const uniqueCapIds = Array.from(new Set(capVariantIds))

  if (uniqueTshirtIds.length === 0 && uniqueCapIds.length === 0) return results

  const supabase = await createClient()

  if (uniqueTshirtIds.length > 0) {
    const { data, error } = await supabase.rpc('get_tshirt_variant_availability', { p_variant_ids: uniqueTshirtIds })
    handleError(error)
    for (const row of (data ?? []) as VariantAvailability[]) results.set(row.variant_id, row)
  }

  if (uniqueCapIds.length > 0) {
    const { data, error } = await supabase.rpc('get_cap_variant_availability', { p_variant_ids: uniqueCapIds })
    handleError(error)
    for (const row of (data ?? []) as VariantAvailability[]) results.set(row.variant_id, row)
  }

  return results
}
