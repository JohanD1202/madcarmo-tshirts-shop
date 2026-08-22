import { describe, expect, it } from 'vitest'
import { isColorOutOfStock, isProductFullyOutOfStock } from './product_stock_status'
import type { TshirtVariant, VariantAvailability } from '@/types/database'

function variant(id: string, color = 'negro', size: TshirtVariant['size'] = 'M'): TshirtVariant {
  return { id, tshirt_id: 'tshirt-1', color, size, available: true }
}

function availability(variantId: string, available: number): VariantAvailability {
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

// Corrección "detalle de camiseta: color sin ninguna talla disponible".
describe('isColorOutOfStock', () => {
  it('color agotado: todas sus tallas gestionadas y sin unidades', () => {
    const variants = [variant('v1', 'negro', 'M'), variant('v2', 'negro', 'L'), variant('v3', 'blanco', 'M')]
    const map = new Map([
      ['v1', availability('v1', 0)],
      ['v2', availability('v2', 0)],
      ['v3', availability('v3', 5)],
    ])

    expect(isColorOutOfStock(variants, 'negro', map)).toBe(true)
    expect(isColorOutOfStock(variants, 'blanco', map)).toBe(false)
  })

  it('color con al menos una talla gestionada con unidades no se considera agotado', () => {
    const variants = [variant('v1', 'negro', 'M'), variant('v2', 'negro', 'L')]
    const map = new Map([
      ['v1', availability('v1', 0)],
      ['v2', availability('v2', 3)],
    ])

    expect(isColorOutOfStock(variants, 'negro', map)).toBe(false)
  })

  it('una talla NO gestionada (ausente del mapa) evita el estado "agotado" del color', () => {
    const variants = [variant('v1', 'negro', 'M'), variant('v2', 'negro', 'L')]
    // v2 nunca aparece en el mapa -> no gestionada -> disponibilidad ilimitada.
    const map = new Map([['v1', availability('v1', 0)]])

    expect(isColorOutOfStock(variants, 'negro', map)).toBe(false)
  })

  it('una talla oculta de catálogo (available=false) cuenta como no disponible aunque tenga stock gestionado', () => {
    const variants: TshirtVariant[] = [
      { id: 'v1', tshirt_id: 'tshirt-1', color: 'negro', size: 'M', available: false },
      { id: 'v2', tshirt_id: 'tshirt-1', color: 'negro', size: 'L', available: false },
    ]
    const map = new Map([
      ['v1', availability('v1', 5)],
      ['v2', availability('v2', 5)],
    ])

    expect(isColorOutOfStock(variants, 'negro', map)).toBe(true)
  })

  it('color sin ninguna variante no se considera agotado (nada que mostrar como agotado)', () => {
    const variants = [variant('v1', 'negro', 'M')]

    expect(isColorOutOfStock(variants, 'azul', new Map())).toBe(false)
  })

  it('color totalmente no gestionado (ninguna talla en el mapa) no se considera agotado', () => {
    const variants = [variant('v1', 'negro', 'M'), variant('v2', 'negro', 'L')]

    expect(isColorOutOfStock(variants, 'negro', new Map())).toBe(false)
  })
})
