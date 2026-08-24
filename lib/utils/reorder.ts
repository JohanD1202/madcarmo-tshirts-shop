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
// UPDATE fila por fila a propósito, NO upsert por lotes: una versión
// anterior de esta función usaba `.upsert(rows, { onConflict: 'id' })` con
// SOLO {id, display_order} para reducir round-trips, pero eso rompía la
// creación de camisetas/gorras/Combos en producción — confirmado contra la
// base real: `INSERT ... ON CONFLICT (id) DO UPDATE` construye la fila
// candidata completa (con NULL para toda columna NOT NULL que no venga en
// el payload, ej. combo.name/tshirt.name) y Postgres valida esas
// restricciones ANTES de resolver el conflicto — incluso cuando la fila YA
// EXISTE y el resultado final iba a ser un UPDATE normal. Eso disparaba
// "null value in column "name" of relation "combo" violates not-null
// constraint" en createCombo -> moveComboToPosition -> persistDisplayOrder,
// cada vez que se creaba un Combo (y, por el mismo motivo, cada vez que se
// creaba una camiseta o gorra, o se arrastraba cualquier listado). Un
// UPDATE real (no upsert) nunca reconstruye la fila completa: solo toca las
// columnas indicadas, así que no puede violar un NOT NULL de una columna
// que ni siquiera está en este UPDATE.
export async function persistDisplayOrder(
  supabase: SupabaseServerClient,
  table: 'tags' | 'categories' | 'tshirt' | 'cap' | 'combo',
  orderedIds: string[]
): Promise<void> {
  const tempResults = await Promise.all(
    orderedIds.map((id, index) =>
      supabase.from(table).update({ display_order: -(TEMP_OFFSET + index) }).eq('id', id)
    )
  )
  tempResults.forEach((result) => handleError(result.error))

  const finalResults = await Promise.all(
    orderedIds.map((id, index) => supabase.from(table).update({ display_order: index + 1 }).eq('id', id))
  )
  finalResults.forEach((result) => handleError(result.error))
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
