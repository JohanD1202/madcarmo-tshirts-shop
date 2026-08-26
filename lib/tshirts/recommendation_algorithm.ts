// Algoritmo puro de "productos recomendados" (sin acceso a datos, ver
// lib/services/tshirt_recommendations_service.ts para la versión conectada
// a Supabase) — extraído así para poder probarse sin red/DB, mismo patrón
// que lib/tshirts/product_stock_status.ts / lib/combos/combo_stock_status.ts.
//
// Cascada de prioridad (no se mezcla aleatorio mientras existan candidatos
// de una prioridad superior):
//   P1: mismo tipo + misma colección + mismas etiquetas
//   P2: misma colección + mismas etiquetas
//   P3: misma colección
//   P4: mismas etiquetas
//   P5: mismo tipo
//   Fallback: aleatorio del resto del catálogo, solo si tras P1-P5 no se
//   llega al mínimo deseado.
//
// `type` viaja como string genérico (no un literal fijo 'tshirt') para que
// este mismo algoritmo se pueda reutilizar el día que Gorras/Combos tengan
// su propio carrusel de recomendados — hoy el único llamador real
// (tshirt_recommendations_service.ts) siempre pasa 'tshirt' para todo el
// catálogo consultado, así que P1 y P2 coinciden en la práctica (todo
// candidato ya comparte tipo con el producto actual) y P5 termina
// funcionando como "cualquier otra camiseta" — comportamiento correcto y
// documentado, no un caso especial.
export const RECOMMENDATIONS_MAX = 12
export const RECOMMENDATIONS_MIN_DESIRED = 8

export type RecommendationCandidate = {
  id: string
  type: string
  categoryIds: string[]
  tagIds: string[]
}

function hasOverlap(a: string[], b: string[]): boolean {
  if (a.length === 0 || b.length === 0) return false
  const set = new Set(b)
  return a.some((value) => set.has(value))
}

// Fisher-Yates — usado tanto para no favorecer siempre a los mismos
// productos dentro de un mismo nivel de prioridad, como para elegir el
// relleno aleatorio final.
function shuffle<T>(items: T[]): T[] {
  const copy = [...items]
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[copy[i], copy[j]] = [copy[j], copy[i]]
  }
  return copy
}

export function pickRecommendedIds(
  current: RecommendationCandidate,
  catalog: RecommendationCandidate[],
  max: number = RECOMMENDATIONS_MAX,
  minDesired: number = RECOMMENDATIONS_MIN_DESIRED
): string[] {
  // Nunca recomendar el producto actual, y nunca dos veces el mismo
  // candidato aunque matchee varios niveles de prioridad a la vez (ver
  // `selectedIds` dentro de `take`).
  const others = catalog.filter((candidate) => candidate.id !== current.id)

  const selectedIds = new Set<string>()
  const selected: string[] = []

  function take(pool: RecommendationCandidate[]) {
    if (selected.length >= max) return
    const room = max - selected.length
    const eligible = pool.filter((candidate) => !selectedIds.has(candidate.id))
    for (const candidate of shuffle(eligible).slice(0, room)) {
      selected.push(candidate.id)
      selectedIds.add(candidate.id)
    }
  }

  const sameType = (candidate: RecommendationCandidate) => candidate.type === current.type
  const sameCategory = (candidate: RecommendationCandidate) => hasOverlap(candidate.categoryIds, current.categoryIds)
  const sameTags = (candidate: RecommendationCandidate) => hasOverlap(candidate.tagIds, current.tagIds)

  take(others.filter((candidate) => sameType(candidate) && sameCategory(candidate) && sameTags(candidate))) // P1
  take(others.filter((candidate) => sameCategory(candidate) && sameTags(candidate))) // P2
  take(others.filter(sameCategory)) // P3
  take(others.filter(sameTags)) // P4
  take(others.filter(sameType)) // P5

  // Relleno aleatorio SOLO si, tras agotar las 5 prioridades, sigue sin
  // alcanzarse el mínimo deseado (ver requisito "no hace falta completar
  // hasta 12 si ya se superó el mínimo de 8" — el tope de 12 se respeta
  // arriba en cada `take`, nunca se rellena de más solo por rellenar).
  if (selected.length < minDesired) {
    const remaining = others.filter((candidate) => !selectedIds.has(candidate.id))
    const need = Math.min(minDesired - selected.length, max - selected.length, remaining.length)
    for (const candidate of shuffle(remaining).slice(0, need)) {
      selected.push(candidate.id)
      selectedIds.add(candidate.id)
    }
  }

  return selected
}
