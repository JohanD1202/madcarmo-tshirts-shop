import { describe, expect, it } from 'vitest'
import {
  UNIVERSAL_COMBO_SIZE,
  comboSizeKeys,
  isComboFullyOutOfStock,
  isComboSizeAvailable,
  hasComboAvailabilityData,
  isComboUnavailableInGrid,
  pickDefaultAvailableComboSize,
  comboAvailabilityForQuantityMax,
} from './combo_stock_status'
import type { ComboAvailability } from '@/types/database'

function makeAvailability(overrides: Partial<ComboAvailability> = {}): ComboAvailability {
  return {
    combo_id: 'combo-1',
    size: 'M',
    available: 5,
    is_out_of_stock: false,
    is_low_stock: false,
    ...overrides,
  }
}

describe('comboSizeKeys', () => {
  it('devuelve las tallas del combo tal cual cuando incluye camisetas', () => {
    expect(comboSizeKeys(['M', 'L'])).toEqual(['M', 'L'])
  })

  it('devuelve el sentinel universal cuando el combo no incluye ninguna camiseta', () => {
    expect(comboSizeKeys([])).toEqual([UNIVERSAL_COMBO_SIZE])
  })
})

describe('isComboSizeAvailable', () => {
  it('Caso A: talla con stock real -> disponible', () => {
    const map = new Map([['L', makeAvailability({ size: 'L', available: 1, is_out_of_stock: false })]])
    expect(isComboSizeAvailable(map, 'L')).toBe(true)
  })

  it('Caso C: talla marcada is_out_of_stock -> no disponible', () => {
    const map = new Map([['M', makeAvailability({ size: 'M', available: 0, is_out_of_stock: true })]])
    expect(isComboSizeAvailable(map, 'M')).toBe(false)
  })

  it('talla ausente del mapa (no debería ocurrir, pero es defensivo): se trata como disponible, no como agotada', () => {
    const map = new Map<string, ComboAvailability>()
    expect(isComboSizeAvailable(map, 'XL')).toBe(true)
  })

  it('available=null ("sin límite conocido", ningún componente gestionado todavía) nunca cuenta como agotado', () => {
    const map = new Map([['M', makeAvailability({ size: 'M', available: null, is_out_of_stock: false })]])
    expect(isComboSizeAvailable(map, 'M')).toBe(true)
  })
})

describe('isComboFullyOutOfStock', () => {
  it('Caso B: combo con varias camisetas — una talla agotada no agota las demás', () => {
    const map = new Map([
      ['M', makeAvailability({ size: 'M', available: 0, is_out_of_stock: true })],
      ['L', makeAvailability({ size: 'L', available: 3, is_out_of_stock: false })],
    ])
    expect(isComboFullyOutOfStock(['M', 'L'], map)).toBe(false)
  })

  it('todas las tallas agotadas -> combo completo agotado', () => {
    const map = new Map([
      ['M', makeAvailability({ size: 'M', available: 0, is_out_of_stock: true })],
      ['L', makeAvailability({ size: 'L', available: 0, is_out_of_stock: true })],
    ])
    expect(isComboFullyOutOfStock(['M', 'L'], map)).toBe(true)
  })

  it('combo sin camisetas (solo gorras): usa el sentinel universal para decidir si está agotado', () => {
    const outOfStockMap = new Map([[UNIVERSAL_COMBO_SIZE, makeAvailability({ size: UNIVERSAL_COMBO_SIZE, available: 0, is_out_of_stock: true })]])
    expect(isComboFullyOutOfStock([], outOfStockMap)).toBe(true)

    const availableMap = new Map([[UNIVERSAL_COMBO_SIZE, makeAvailability({ size: UNIVERSAL_COMBO_SIZE, available: 4, is_out_of_stock: false })]])
    expect(isComboFullyOutOfStock([], availableMap)).toBe(false)
  })

  it('ninguna talla gestionada todavía (mapa vacío): nunca se considera agotado', () => {
    expect(isComboFullyOutOfStock(['M', 'L'], new Map())).toBe(false)
  })
})

// Listado (/combos) y Favoritos: contrato distinto al del detalle — acá
// `undefined` (la consulta en lote no trajo nada para este combo) SIEMPRE
// se trata como agotado, nunca como "ilimitado". Ver comentario de cabecera
// de combo_stock_status.ts.
describe('hasComboAvailabilityData', () => {
  it('false cuando no hay ningún dato para este combo (falló el lote, o el id no vino en el resultado)', () => {
    expect(hasComboAvailabilityData(undefined)).toBe(false)
  })

  it('true cuando sí hay un mapa de disponibilidad, aunque esté vacío', () => {
    expect(hasComboAvailabilityData(new Map())).toBe(true)
  })
})

describe('isComboUnavailableInGrid', () => {
  it('Caso A: combo con stock disponible -> no se considera agotado en el listado', () => {
    const map = new Map([['M', makeAvailability({ size: 'M', available: 5, is_out_of_stock: false })]])
    expect(isComboUnavailableInGrid(['M'], map)).toBe(false)
  })

  it('Caso C: combo completamente agotado -> agotado en el listado', () => {
    const map = new Map([['M', makeAvailability({ size: 'M', available: 0, is_out_of_stock: true })]])
    expect(isComboUnavailableInGrid(['M'], map)).toBe(true)
  })

  it('sin datos de disponibilidad (lote falló para este combo) -> se trata como agotado, NUNCA como disponible', () => {
    expect(isComboUnavailableInGrid(['M', 'L'], undefined)).toBe(true)
  })
})

describe('pickDefaultAvailableComboSize', () => {
  it('elige la primera talla realmente disponible, no simplemente la primera de la lista', () => {
    const map = new Map([
      ['M', makeAvailability({ size: 'M', available: 0, is_out_of_stock: true })],
      ['L', makeAvailability({ size: 'L', available: 3, is_out_of_stock: false })],
    ])
    expect(pickDefaultAvailableComboSize(['M', 'L'], map)).toBe('L')
  })

  it('nunca preselecciona una talla agotada: si todas lo están, devuelve null', () => {
    const map = new Map([
      ['M', makeAvailability({ size: 'M', available: 0, is_out_of_stock: true })],
      ['L', makeAvailability({ size: 'L', available: 0, is_out_of_stock: true })],
    ])
    expect(pickDefaultAvailableComboSize(['M', 'L'], map)).toBeNull()
  })

  it('sin datos de disponibilidad: nunca preselecciona ninguna talla', () => {
    expect(pickDefaultAvailableComboSize(['M', 'L'], undefined)).toBeNull()
  })

  it('combo sin camisetas (solo gorras) con stock: preselecciona el sentinel universal', () => {
    const map = new Map([[UNIVERSAL_COMBO_SIZE, makeAvailability({ size: UNIVERSAL_COMBO_SIZE, available: 2, is_out_of_stock: false })]])
    expect(pickDefaultAvailableComboSize([], map)).toBe(UNIVERSAL_COMBO_SIZE)
  })
})

describe('comboAvailabilityForQuantityMax', () => {
  it('available numérico: se pasa tal cual', () => {
    expect(comboAvailabilityForQuantityMax(makeAvailability({ available: 4 }))).toEqual({ available: 4 })
  })

  it('available=null ("sin límite conocido"): se traduce a undefined, nunca a un tope de 0', () => {
    expect(comboAvailabilityForQuantityMax(makeAvailability({ available: null }))).toBeUndefined()
  })

  it('sin disponibilidad (undefined): undefined', () => {
    expect(comboAvailabilityForQuantityMax(undefined)).toBeUndefined()
  })
})
