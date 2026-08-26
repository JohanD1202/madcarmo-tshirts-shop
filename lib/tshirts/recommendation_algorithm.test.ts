import { describe, expect, it } from 'vitest'
import { pickRecommendedIds, RECOMMENDATIONS_MAX, RECOMMENDATIONS_MIN_DESIRED, type RecommendationCandidate } from './recommendation_algorithm'

function makeCandidate(overrides: Partial<RecommendationCandidate> = {}): RecommendationCandidate {
  return {
    id: 'p-0',
    type: 'tshirt',
    categoryIds: [],
    tagIds: [],
    ...overrides,
  }
}

const current = makeCandidate({ id: 'current', type: 'tshirt', categoryIds: ['cat-1'], tagIds: ['tag-1'] })

describe('pickRecommendedIds', () => {
  it('nunca incluye el producto actual aunque esté en el catálogo pasado', () => {
    const catalog = [
      current,
      makeCandidate({ id: 'a', categoryIds: ['cat-1'], tagIds: ['tag-1'] }),
    ]

    const result = pickRecommendedIds(current, catalog)

    expect(result).not.toContain('current')
    expect(result).toEqual(['a'])
  })

  it('Prioridad 1 (tipo + colección + etiquetas) se agota antes de tocar prioridades inferiores', () => {
    const p1 = Array.from({ length: 5 }, (_, i) =>
      makeCandidate({ id: `p1-${i}`, type: 'tshirt', categoryIds: ['cat-1'], tagIds: ['tag-1'] })
    )
    // Solo colección (P3), nunca deberían aparecer mientras P1 ya cubre el máximo.
    const p3Only = Array.from({ length: 20 }, (_, i) => makeCandidate({ id: `p3-${i}`, categoryIds: ['cat-1'], tagIds: [] }))

    const result = pickRecommendedIds(current, [...p1, ...p3Only], /* max */ 5)

    expect(new Set(result)).toEqual(new Set(p1.map((c) => c.id)))
  })

  it('Prioridad 3 (misma colección) se prefiere sobre Prioridad 4 (mismas etiquetas) al completar', () => {
    const p3 = [makeCandidate({ id: 'p3-a', categoryIds: ['cat-1'], tagIds: [] })]
    const p4 = Array.from({ length: 10 }, (_, i) => makeCandidate({ id: `p4-${i}`, categoryIds: [], tagIds: ['tag-1'] }))

    const result = pickRecommendedIds(current, [...p3, ...p4], /* max */ 1)

    expect(result).toEqual(['p3-a'])
  })

  it('Prioridad 5 (mismo tipo) se usa antes que el relleno aleatorio de otro tipo', () => {
    const sameType = Array.from({ length: 3 }, (_, i) => makeCandidate({ id: `st-${i}`, type: 'tshirt' }))
    const otherType = Array.from({ length: 10 }, (_, i) => makeCandidate({ id: `ot-${i}`, type: 'cap' }))

    const result = pickRecommendedIds(current, [...sameType, ...otherType], /* max */ 3, /* minDesired */ 3)

    expect(new Set(result)).toEqual(new Set(sameType.map((c) => c.id)))
  })

  it('no repite productos aunque un candidato matchee varias prioridades a la vez', () => {
    const overlapping = makeCandidate({ id: 'overlap', type: 'tshirt', categoryIds: ['cat-1'], tagIds: ['tag-1'] })

    const result = pickRecommendedIds(current, [overlapping])

    expect(result).toEqual(['overlap'])
    expect(new Set(result).size).toBe(result.length)
  })

  it('respeta el tope máximo aunque haya más candidatos de Prioridad 1 disponibles', () => {
    const p1 = Array.from({ length: 20 }, (_, i) =>
      makeCandidate({ id: `p1-${i}`, type: 'tshirt', categoryIds: ['cat-1'], tagIds: ['tag-1'] })
    )

    const result = pickRecommendedIds(current, p1)

    expect(result).toHaveLength(RECOMMENDATIONS_MAX)
    expect(new Set(result).size).toBe(RECOMMENDATIONS_MAX)
  })

  it('completa con relleno aleatorio hasta el mínimo deseado cuando las prioridades no alcanzan', () => {
    // Solo 3 candidatos con alguna señal real (P3); el resto no comparte
    // nada con el producto actual — deben completarse desde ahí hasta 8.
    const signal = [
      makeCandidate({ id: 's-0', categoryIds: ['cat-1'] }),
      makeCandidate({ id: 's-1', categoryIds: ['cat-1'] }),
      makeCandidate({ id: 's-2', categoryIds: ['cat-1'] }),
    ]
    const noSignal = Array.from({ length: 10 }, (_, i) =>
      makeCandidate({ id: `ns-${i}`, type: 'other', categoryIds: [], tagIds: [] })
    )

    const result = pickRecommendedIds(current, [...signal, ...noSignal])

    expect(result).toHaveLength(RECOMMENDATIONS_MIN_DESIRED)
    for (const id of signal.map((c) => c.id)) expect(result).toContain(id)
    expect(new Set(result).size).toBe(RECOMMENDATIONS_MIN_DESIRED)
  })

  it('si el catálogo entero (sin el actual) tiene menos que el mínimo deseado, devuelve lo que haya sin duplicar ni fallar', () => {
    const onlyFew = Array.from({ length: 4 }, (_, i) => makeCandidate({ id: `few-${i}`, type: 'other' }))

    const result = pickRecommendedIds(current, onlyFew)

    expect(result).toHaveLength(4)
    expect(new Set(result)).toEqual(new Set(onlyFew.map((c) => c.id)))
  })

  it('no rellena aleatoriamente más allá de 12 aunque el mínimo ya esté cubierto con menos', () => {
    // 9 candidatos reales de prioridad alta (mayor al mínimo de 8) + 50 sin
    // ninguna señal: no debe completarse hasta 12 con relleno aleatorio.
    const strong = Array.from({ length: 9 }, (_, i) =>
      makeCandidate({ id: `strong-${i}`, type: 'tshirt', categoryIds: ['cat-1'], tagIds: ['tag-1'] })
    )
    const filler = Array.from({ length: 50 }, (_, i) => makeCandidate({ id: `filler-${i}`, type: 'other' }))

    const result = pickRecommendedIds(current, [...strong, ...filler])

    expect(result).toHaveLength(9)
    expect(new Set(result)).toEqual(new Set(strong.map((c) => c.id)))
  })

  it('devuelve vacío cuando no hay ningún otro producto en el catálogo', () => {
    expect(pickRecommendedIds(current, [current])).toEqual([])
    expect(pickRecommendedIds(current, [])).toEqual([])
  })
})
