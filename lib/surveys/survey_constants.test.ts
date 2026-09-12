import { describe, expect, it } from 'vitest'
import {
  computeNpsStats,
  formatNps,
  interpretNps,
  isValidNpsScore,
  npsCategory,
  motivationDistribution,
  searchResultDistribution,
  normalizeImprovementMessage,
  validateSurveyInput,
  IMPROVEMENT_MESSAGE_MAX_LENGTH,
} from './survey_constants'

describe('npsCategory', () => {
  it('clasifica 0-6 como detractor, 7-8 pasivo, 9-10 promotor', () => {
    for (const s of [0, 1, 2, 3, 4, 5, 6]) expect(npsCategory(s)).toBe('detractor')
    for (const s of [7, 8]) expect(npsCategory(s)).toBe('passive')
    for (const s of [9, 10]) expect(npsCategory(s)).toBe('promoter')
  })
})

describe('isValidNpsScore', () => {
  it('acepta solo enteros 0..10', () => {
    for (const s of [0, 5, 10]) expect(isValidNpsScore(s)).toBe(true)
    for (const s of [-1, 11, 3.5, NaN, Infinity, '5', null, undefined, {}]) {
      expect(isValidNpsScore(s as unknown)).toBe(false)
    }
  })
})

describe('computeNpsStats', () => {
  it('con 0 respuestas devuelve todo en cero y nps = null (sin NaN / Infinity)', () => {
    const stats = computeNpsStats([])
    expect(stats).toEqual({
      total: 0,
      promoters: 0,
      passives: 0,
      detractors: 0,
      promoterPct: 0,
      passivePct: 0,
      detractorPct: 0,
      nps: null,
    })
    expect(Number.isNaN(stats.promoterPct)).toBe(false)
    expect(Number.isFinite(stats.promoterPct)).toBe(true)
  })

  it('calcula porcentajes y NPS con la fórmula estándar', () => {
    // 5 promotores, 2 pasivos, 3 detractores (total 10)
    const scores = [9, 10, 9, 9, 10, 7, 8, 0, 3, 6]
    const stats = computeNpsStats(scores)
    expect(stats.total).toBe(10)
    expect(stats.promoters).toBe(5)
    expect(stats.passives).toBe(2)
    expect(stats.detractors).toBe(3)
    expect(stats.promoterPct).toBe(50)
    expect(stats.passivePct).toBe(20)
    expect(stats.detractorPct).toBe(30)
    // NPS = 50 - 30 = 20
    expect(stats.nps).toBe(20)
  })

  it('NPS puede ser negativo y siempre queda en [-100, 100]', () => {
    expect(computeNpsStats([0, 0, 0, 9]).nps).toBe(-50) // 25% prom - 75% detr
    expect(computeNpsStats([10, 10, 10]).nps).toBe(100)
    expect(computeNpsStats([0, 0, 0]).nps).toBe(-100)
    for (const nps of [computeNpsStats([10]).nps, computeNpsStats([0]).nps]) {
      expect(nps).toBeGreaterThanOrEqual(-100)
      expect(nps).toBeLessThanOrEqual(100)
    }
  })

  it('descarta puntuaciones inválidas antes de calcular', () => {
    const stats = computeNpsStats([9, 10, 99, -3, 5.5, Number.NaN] as number[])
    expect(stats.total).toBe(2)
    expect(stats.nps).toBe(100)
  })

  it('redondea los porcentajes a 1 decimal', () => {
    const stats = computeNpsStats([9, 7, 0]) // 33.333...% cada categoría
    expect(stats.promoterPct).toBe(33.3)
    expect(stats.detractorPct).toBe(33.3)
    expect(stats.nps).toBe(0) // round(33.33 - 33.33)
  })
})

describe('formatNps', () => {
  it('formatea con signo y muestra — cuando no hay datos', () => {
    expect(formatNps(null)).toBe('—')
    expect(formatNps(0)).toBe('0')
    expect(formatNps(42)).toBe('+42')
    expect(formatNps(-17)).toBe('-17')
  })
})

describe('interpretNps', () => {
  it('devuelve null cuando no hay NPS', () => {
    expect(interpretNps(null)).toBeNull()
  })

  it('cambia de franja según el valor', () => {
    expect(interpretNps(-1)?.band).toBe('negativo')
    expect(interpretNps(0)?.band).toBe('0-30')
    expect(interpretNps(30)?.band).toBe('0-30')
    expect(interpretNps(31)?.band).toBe('31-50')
    expect(interpretNps(50)?.band).toBe('31-50')
    expect(interpretNps(51)?.band).toBe('51-70')
    expect(interpretNps(70)?.band).toBe('51-70')
    expect(interpretNps(71)?.band).toBe('71-100')
    expect(interpretNps(100)?.band).toBe('71-100')
  })

  it('cada franja trae headline y detail no vacíos', () => {
    for (const nps of [-40, 10, 40, 60, 90]) {
      const i = interpretNps(nps)
      expect(i?.headline.length).toBeGreaterThan(0)
      expect(i?.detail.length).toBeGreaterThan(0)
    }
  })
})

describe('normalizeImprovementMessage', () => {
  it('recorta, colapsa espacios y devuelve null si queda vacío', () => {
    expect(normalizeImprovementMessage('   ')).toBeNull()
    expect(normalizeImprovementMessage(null)).toBeNull()
    expect(normalizeImprovementMessage(undefined)).toBeNull()
    expect(normalizeImprovementMessage('  hola   mundo  ')).toBe('hola mundo')
    expect(normalizeImprovementMessage('a\r\nb')).toBe('a\nb')
  })

  it('acota la longitud máxima', () => {
    const long = 'x'.repeat(IMPROVEMENT_MESSAGE_MAX_LENGTH + 500)
    expect(normalizeImprovementMessage(long)?.length).toBe(IMPROVEMENT_MESSAGE_MAX_LENGTH)
  })
})

describe('validateSurveyInput', () => {
  const valid = {
    npsScore: 9,
    purchaseMotivations: ['mejores_precios', 'variedad_producto'],
    searchResult: 'si_encontre',
    improvementMessage: '  Todo bien  ',
  }

  it('acepta un payload válido y normaliza', () => {
    const result = validateSurveyInput(valid)
    expect(result.ok).toBe(true)
    if (result.ok) {
      expect(result.value.npsScore).toBe(9)
      expect(result.value.searchResult).toBe('si_encontre')
      expect(result.value.improvementMessage).toBe('Todo bien')
    }
  })

  it('deduplica y descarta motivaciones fuera del dominio', () => {
    const result = validateSurveyInput({
      ...valid,
      purchaseMotivations: ['mejores_precios', 'mejores_precios', 'no_existe', ''],
    })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.purchaseMotivations).toEqual(['mejores_precios'])
  })

  it('rechaza sin ninguna motivación', () => {
    const result = validateSurveyInput({ ...valid, purchaseMotivations: [] })
    expect(result.ok).toBe(false)
    if (!result.ok) expect(result.fieldErrors.purchaseMotivations).toBeDefined()
  })

  it('rechaza NPS ausente o fuera de rango', () => {
    for (const npsScore of [null, -1, 11, 5.5]) {
      const result = validateSurveyInput({ ...valid, npsScore: npsScore as number | null })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.fieldErrors.npsScore).toBeDefined()
    }
  })

  it('rechaza search_result inválido o ausente', () => {
    for (const searchResult of [null, 'foo', '']) {
      const result = validateSurveyInput({ ...valid, searchResult })
      expect(result.ok).toBe(false)
      if (!result.ok) expect(result.fieldErrors.searchResult).toBeDefined()
    }
  })

  it('el comentario es opcional', () => {
    const result = validateSurveyInput({ ...valid, improvementMessage: null })
    expect(result.ok).toBe(true)
    if (result.ok) expect(result.value.improvementMessage).toBeNull()
  })
})

describe('motivationDistribution', () => {
  it('cuenta por opción, calcula % sobre el total de respuestas y ordena por cantidad', () => {
    const rows = motivationDistribution([
      ['mejores_precios', 'variedad_producto'],
      ['mejores_precios'],
      ['mejores_precios', 'planes_fidelizacion'],
      ['no_valida'],
      [],
    ])
    const precios = rows.find((r) => r.value === 'mejores_precios')!
    expect(precios.count).toBe(3)
    expect(precios.pct).toBe(60) // 3 de 5 respuestas
    expect(rows[0].value).toBe('mejores_precios') // más elegida primero
    expect(rows).toHaveLength(7) // siempre las 7 opciones
  })

  it('con 0 respuestas: todo en cero, sin NaN', () => {
    const rows = motivationDistribution([])
    expect(rows.every((r) => r.count === 0 && r.pct === 0)).toBe(true)
  })
})

describe('searchResultDistribution', () => {
  it('cuenta, calcula % (~100 en total) y ordena por cantidad', () => {
    const rows = searchResultDistribution([
      'si_encontre',
      'si_encontre',
      'no_encontre',
      'solo_mirando',
      'basura',
    ])
    expect(rows.find((r) => r.value === 'si_encontre')!.count).toBe(2)
    expect(rows.find((r) => r.value === 'si_encontre')!.pct).toBe(40) // 2 de 5
    expect(rows[0].value).toBe('si_encontre')
    expect(rows).toHaveLength(5)
  })

  it('con 0 respuestas: todo en cero, sin NaN', () => {
    const rows = searchResultDistribution([])
    expect(rows.every((r) => r.count === 0 && r.pct === 0)).toBe(true)
  })
})
