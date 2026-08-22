import { describe, expect, it } from 'vitest'
import { parseVariantStockInput } from './variant_stock_input'

describe('parseVariantStockInput', () => {
  it.each(['0', '1', '2', '10', '100'])('acepta "%s" como inventario válido', (raw) => {
    expect(parseVariantStockInput(raw)).toBe(Number(raw))
  })

  it.each(['-1', '1.5', 'abc', '', ' ', 'null', 'undefined', '1 0', '+1', 'NaN'])(
    'rechaza "%s" como inventario inválido',
    (raw) => {
      expect(parseVariantStockInput(raw)).toBeNull()
    }
  )
})
