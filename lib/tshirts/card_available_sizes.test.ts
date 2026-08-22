import { describe, expect, it } from 'vitest'
import { pickCardAvailableSizes } from './card_available_sizes'

type FakeVariant = { id: string; size: string; available: boolean }

function variant(id: string, size: string, available = true): FakeVariant {
  return { id, size, available }
}

function availabilityMap(entries: [string, boolean][]): Map<string, { is_out_of_stock: boolean }> {
  return new Map(entries.map(([id, isOutOfStock]) => [id, { is_out_of_stock: isOutOfStock }]))
}

describe('pickCardAvailableSizes', () => {
  it('S=1, M=0 -> solo muestra S', () => {
    const variants = [variant('s', 'S'), variant('m', 'M')]
    const availability = availabilityMap([
      ['s', false], // available=1 -> is_out_of_stock=false
      ['m', true], // available=0 -> is_out_of_stock=true
    ])
    const result = pickCardAvailableSizes(variants, availability)
    expect(result.map((v) => v.size)).toEqual(['S'])
  })

  it('S=0, M=5 -> solo muestra M', () => {
    const variants = [variant('s', 'S'), variant('m', 'M')]
    const availability = availabilityMap([
      ['s', true],
      ['m', false],
    ])
    const result = pickCardAvailableSizes(variants, availability)
    expect(result.map((v) => v.size)).toEqual(['M'])
  })

  it('S=0, M=0 -> no muestra ninguna talla', () => {
    const variants = [variant('s', 'S'), variant('m', 'M')]
    const availability = availabilityMap([
      ['s', true],
      ['m', true],
    ])
    const result = pickCardAvailableSizes(variants, availability)
    expect(result).toHaveLength(0)
  })

  it('S=1, M=1 -> muestra ambas', () => {
    const variants = [variant('s', 'S'), variant('m', 'M')]
    const availability = availabilityMap([
      ['s', false],
      ['m', false],
    ])
    const result = pickCardAvailableSizes(variants, availability)
    expect(result.map((v) => v.size)).toEqual(['S', 'M'])
  })

  it('respeta el orden XS → S → M → L → XL → XXL sin importar el orden de entrada', () => {
    const variants = [
      variant('xl', 'XL'),
      variant('xs', 'XS'),
      variant('l', 'L'),
      variant('xxl', 'XXL'),
      variant('m', 'M'),
      variant('s', 'S'),
    ]
    const result = pickCardAvailableSizes(variants)
    expect(result.map((v) => v.size)).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL'])
  })

  it('una variante con exactamente 1 unidad se muestra y es seleccionable (no exige > 1)', () => {
    const variants = [variant('s', 'S')]
    const availability = availabilityMap([['s', false]])
    expect(pickCardAvailableSizes(variants, availability).map((v) => v.size)).toEqual(['S'])
  })

  it('variante no gestionada (sin entrada en el mapa de disponibilidad) se considera disponible', () => {
    const variants = [variant('s', 'S')]
    expect(pickCardAvailableSizes(variants, new Map()).map((v) => v.size)).toEqual(['S'])
    expect(pickCardAvailableSizes(variants).map((v) => v.size)).toEqual(['S'])
  })

  it('variante oculta en catálogo (available=false) nunca se muestra, aunque tenga stock', () => {
    const variants = [variant('s', 'S', false)]
    const availability = availabilityMap([['s', false]])
    expect(pickCardAvailableSizes(variants, availability)).toHaveLength(0)
  })
})
