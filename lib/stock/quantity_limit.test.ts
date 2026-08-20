import { describe, expect, it } from 'vitest'
import { computeQuantityMax, isVariantPurchasable } from './quantity_limit'

// Corrección "límite de cantidad de gorras" — casos A/B/C de la
// especificación de esta corrección urgente.
describe('computeQuantityMax', () => {
  it('A: gorra con stock 1 -> máximo es 1 (nunca 2, 3, 4...)', () => {
    expect(computeQuantityMax({ available: 1 })).toBe(1)
  })

  it('B: gorra con stock 5 -> máximo es 5', () => {
    expect(computeQuantityMax({ available: 5 })).toBe(5)
  })

  it('gorra agotada (available=0) -> nunca devuelve un máximo de 0 (evita un max inválido si igual se invoca QuantitySelector)', () => {
    expect(computeQuantityMax({ available: 0 })).toBe(1)
  })

  it('variante NO gestionada (sin disponibilidad resuelta) -> undefined, sin tope real (comportamiento anterior)', () => {
    expect(computeQuantityMax(undefined)).toBeUndefined()
    expect(computeQuantityMax(null)).toBeUndefined()
  })
})

describe('isVariantPurchasable', () => {
  it('C: gorra agotada (is_out_of_stock=true) no puede agregarse al carrito, aunque esté visible en catálogo', () => {
    expect(isVariantPurchasable(true, { is_out_of_stock: true })).toBe(false)
  })

  it('gorra gestionada con unidades disponibles y visible en catálogo -> puede agregarse', () => {
    expect(isVariantPurchasable(true, { is_out_of_stock: false })).toBe(true)
  })

  it('variante oculta en catálogo (available=false) nunca puede agregarse, sin importar el stock', () => {
    expect(isVariantPurchasable(false, { is_out_of_stock: false })).toBe(false)
    expect(isVariantPurchasable(false, undefined)).toBe(false)
  })

  it('variante NO gestionada y visible en catálogo -> puede agregarse (disponibilidad ilimitada, comportamiento anterior)', () => {
    expect(isVariantPurchasable(true, undefined)).toBe(true)
    expect(isVariantPurchasable(true, null)).toBe(true)
  })
})
