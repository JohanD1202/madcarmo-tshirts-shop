import { describe, expect, it } from 'vitest'
import { persistDisplayOrder } from './reorder'

type RecordedCall = { method: 'update' | 'upsert'; table: string; payload: Record<string, unknown>; id?: string }

// Fake mínimo del cliente de Supabase: solo lo que persistDisplayOrder
// realmente usa (.from(table).update(payload).eq('id', id)). Registra cada
// llamada para poder verificar exactamente qué se envió — en particular,
// que NUNCA se use upsert() (ver comentario de persistDisplayOrder.ts) y
// que el payload de cada UPDATE contenga únicamente `display_order`, nunca
// ninguna otra columna.
function makeFakeSupabase(calls: RecordedCall[]) {
  return {
    from(table: string) {
      return {
        update(payload: Record<string, unknown>) {
          return {
            eq(_column: string, id: string) {
              calls.push({ method: 'update', table, payload, id })
              return Promise.resolve({ error: null })
            },
          }
        },
        upsert(payload: Record<string, unknown>) {
          calls.push({ method: 'upsert', table, payload })
          return Promise.resolve({ error: null })
        },
      }
    },
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any
}

// Regresión: una versión anterior de persistDisplayOrder usaba
// `.upsert(rows, { onConflict: 'id' })` con un payload de solo {id,
// display_order} para agrupar las escrituras en menos round-trips. Eso
// rompía la creación de camisetas/gorras/Combos en producción: Postgres
// construye la fila candidata completa antes de resolver el conflicto, y
// cualquier columna NOT NULL ausente del payload (combo.name, tshirt.name,
// etc.) violaba la restricción — incluso cuando la fila YA EXISTÍA y el
// resultado iba a ser un UPDATE normal (confirmado contra la base real:
// "null value in column \"name\" of relation \"combo\" violates not-null
// constraint"). persistDisplayOrder debe seguir usando UPDATE real (nunca
// upsert) y el payload de cada UPDATE debe contener ÚNICAMENTE
// display_order, para que sea estructuralmente imposible que vuelva a
// pisar ninguna otra columna.
describe('persistDisplayOrder', () => {
  it('nunca usa upsert() — solo UPDATE fila por fila, con display_order como única columna en el payload', async () => {
    const calls: RecordedCall[] = []
    const supabase = makeFakeSupabase(calls)

    await persistDisplayOrder(supabase, 'combo', ['combo-a', 'combo-b', 'combo-c'])

    expect(calls.every((c) => c.method === 'update')).toBe(true)
    expect(calls.some((c) => c.method === 'upsert')).toBe(false)

    for (const call of calls) {
      expect(Object.keys(call.payload)).toEqual(['display_order'])
    }
  })

  it('reasigna display_order = 1..N en el mismo orden que orderedIds, en dos fases (temporal negativa, luego final)', async () => {
    const calls: RecordedCall[] = []
    const supabase = makeFakeSupabase(calls)

    await persistDisplayOrder(supabase, 'combo', ['combo-a', 'combo-b', 'combo-c'])

    expect(calls).toHaveLength(6) // 3 ids × 2 fases

    const tempPhase = calls.slice(0, 3)
    const finalPhase = calls.slice(3, 6)

    // Fase temporal: valores negativos y únicos entre sí (nunca dos filas
    // comparten el mismo valor temporal, aunque coincidieran en el final).
    const tempValues = tempPhase.map((c) => c.payload.display_order as number)
    expect(tempValues.every((value) => value < 0)).toBe(true)
    expect(new Set(tempValues).size).toBe(tempValues.length)

    // Fase final: 1, 2, 3 en el mismo orden que orderedIds.
    expect(finalPhase.map((c) => ({ id: c.id, display_order: c.payload.display_order }))).toEqual([
      { id: 'combo-a', display_order: 1 },
      { id: 'combo-b', display_order: 2 },
      { id: 'combo-c', display_order: 3 },
    ])
  })

  it('funciona igual para las otras tablas que comparten este helper (tshirt/cap/tags/categories)', async () => {
    const calls: RecordedCall[] = []
    const supabase = makeFakeSupabase(calls)

    await persistDisplayOrder(supabase, 'tshirt', ['tshirt-1'])

    expect(calls).toHaveLength(2)
    expect(calls.every((c) => c.table === 'tshirt' && c.method === 'update')).toBe(true)
  })
})
