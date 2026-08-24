import { handleError } from '@/lib/errors/app_error'
import type { createClient } from '@/lib/supabase/server'

type SupabaseServerClient = Awaited<ReturnType<typeof createClient>>

// Offset fuera de rango de cualquier display_order real (siempre pequeños
// enteros positivos elegidos a mano por el admin), usado como zona temporal
// segura en la fase 1.
const TEMP_OFFSET = 1_000_000

// Reasigna display_order = 1..N según `orderedIds`, en dos fases:
//   1. Cada fila pasa a un valor temporal negativo único (fuera del rango
//      real).
//   2. Cada fila pasa a su valor final (índice + 1).
//
// Necesario porque un simple loop de updates fila por fila puede violar un
// UNIQUE(display_order) (tags) al procesar un swap/reorden: si la fila A
// pasa a ocupar el valor que la fila B todavía tiene en ese instante, la
// primera UPDATE choca contra B antes de que B se actualice. La fase
// temporal elimina cualquier solapamiento posible entre el estado viejo y
// el nuevo. Se usa el mismo helper para `categories` (que hoy no tiene esa
// restricción UNIQUE) por simplicidad y para no duplicar la lógica.
//
// Cada fase es UN solo upsert por lotes (`ON CONFLICT (id) DO UPDATE`, RLS
// ya lo permite: el admin ya inserta filas en las 5 tablas vía este mismo
// cliente en create*), no un UPDATE por fila — con catálogos de cientos de
// productos, un loop de updates individuales (el comportamiento anterior)
// escalaba linealmente en round-trips por cada creación/reordenamiento.
// Mismo resultado final fila por fila, solo agrupado en 2 requests en vez
// de 2×N.
export async function persistDisplayOrder(
  supabase: SupabaseServerClient,
  table: 'tags' | 'categories' | 'tshirt' | 'cap' | 'combo',
  orderedIds: string[]
): Promise<void> {
  if (orderedIds.length === 0) return

  const tempRows = orderedIds.map((id, index) => ({ id, display_order: -(TEMP_OFFSET + index) }))
  const { error: tempError } = await supabase.from(table).upsert(tempRows, { onConflict: 'id' })
  handleError(tempError)

  const finalRows = orderedIds.map((id, index) => ({ id, display_order: index + 1 }))
  const { error: finalError } = await supabase.from(table).upsert(finalRows, { onConflict: 'id' })
  handleError(finalError)
}

// display_order para una fila nueva: al final del listado actual (máximo
// existente + 1). El admin ya no puede elegir el número a mano (ver
// createCategory/createTag) — display_order es exclusivamente propiedad del
// drag & drop (persistDisplayOrder) desde este punto en adelante.
export async function getNextDisplayOrder(
  supabase: SupabaseServerClient,
  table: 'tags' | 'categories' | 'tshirt' | 'cap' | 'combo'
): Promise<number> {
  const { data, error } = await supabase
    .from(table)
    .select('display_order')
    .order('display_order', { ascending: false })
    .limit(1)

  handleError(error)

  const max = (data?.[0]?.display_order as number | undefined) ?? 0
  return max + 1
}
