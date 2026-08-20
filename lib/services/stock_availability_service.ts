import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type { TshirtVariantAvailability } from '@/types/database'

// Lectura pública de disponibilidad (Fase 3) — deliberadamente separado de
// lib/services/stock_service.ts, que es exclusivamente Admin (todas sus
// funciones asumen una sesión ya validada por requireAdmin() y leen/escriben
// tablas con RLS admin-only). Este archivo nunca importa nada de ese, ni al
// revés: reduce el riesgo de que un componente público termine importando
// por error una función admin-only.
//
// get_tshirt_variant_availability es SECURITY DEFINER y está otorgada a
// anon+authenticated (ver la migración) — funciona igual para invitados y
// usuarios logueados, sin ninguna verificación de rol acá.
export async function getTshirtVariantAvailability(variantIds: string[]): Promise<Map<string, TshirtVariantAvailability>> {
  const uniqueIds = Array.from(new Set(variantIds))
  if (uniqueIds.length === 0) return new Map()

  const supabase = await createClient()

  const { data, error } = await supabase.rpc('get_tshirt_variant_availability', { p_variant_ids: uniqueIds })

  handleError(error)

  const rows = (data ?? []) as TshirtVariantAvailability[]
  return new Map(rows.map((row) => [row.variant_id, row]))
}
