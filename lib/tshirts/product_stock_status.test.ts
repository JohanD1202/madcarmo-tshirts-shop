import { describe, expect, it } from 'vitest'
import { isProductFullyOutOfStock } from './product_stock_status'
import type { TshirtVariant, TshirtVariantAvailability } from '@/types/database'

function variant(id: string, color = 'negro', size: TshirtVariant['size'] = 'M'): TshirtVariant {
  return { id, tshirt_id: 'tshirt-1', color, size, available: true }
}

function availability(variantId: string, available: number): TshirtVariantAvailability {
  return { variant_id: variantId, available, is_out_of_stock: available <= 0, is_low_stock: available > 0 && available < 5 }
}

describe('isProductFullyOutOfStock', () => {
  it('producto sin variantes nunca se considera agotado', () => {
    expect(isProductFullyOutOfStock([], new Map())).toBe(false)
  })

  it('producto completamente agotado: todas las variantes gestionadas y sin unidades', () => {
    const variants = [variant('v1'), variant('v2', 'blanco')]
    const map = new Map([
      ['v1', availability('v1', 0)],
      ['v2', availability('v2', 0)],
    ])

    expect(isProductFullyOutOfStock(variants, map)).toBe(true)
  })

  it('producto parcialmente disponible: al menos una variante gestionada con unidades no se considera agotado', () => {
    const variants = [variant('v1'), variant('v2', 'blanco')]
    const map = new Map([
      ['v1', availability('v1', 0)],
      ['v2', availability('v2', 3)],
    ])

    expect(isProductFullyOutOfStock(variants, map)).toBe(false)
  })

  it('una variante NO gestionada (ausente del mapa) evita el estado "agotado", aunque el resto sí lo esté', () => {
    const variants = [variant('v1'), variant('v2', 'blanco')]
    // v2 nunca aparece en el mapa -> no gestionada -> disponibilidad ilimitada.
    const map = new Map([['v1', availability('v1', 0)]])

    expect(isProductFullyOutOfStock(variants, map)).toBe(false)
  })

  it('producto totalmente no gestionado (ninguna variante en el mapa) no se considera agotado', () => {
    const variants = [variant('v1'), variant('v2', 'blanco')]

    expect(isProductFullyOutOfStock(variants, new Map())).toBe(false)
  })
})
