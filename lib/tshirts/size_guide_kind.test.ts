import { describe, expect, it } from 'vitest'
import { getSizeGuideDisplayKind } from './size_guide_kind'

describe('getSizeGuideDisplayKind', () => {
  it('producto de hombre muestra la guía de hombre', () => {
    expect(getSizeGuideDisplayKind(['hombre'])).toBe('hombre')
  })

  it('producto de mujer muestra la guía de mujer', () => {
    expect(getSizeGuideDisplayKind(['mujer'])).toBe('mujer')
  })

  it('producto unisex muestra la guía unisex (Hombre por defecto con selector)', () => {
    expect(getSizeGuideDisplayKind(['unisex'])).toBe('unisex')
  })

  it('unisex tiene prioridad si el producto también trae hombre y/o mujer asignados', () => {
    expect(getSizeGuideDisplayKind(['hombre', 'unisex'])).toBe('unisex')
    expect(getSizeGuideDisplayKind(['hombre', 'mujer', 'unisex'])).toBe('unisex')
  })

  it('producto de niños no muestra ningún enlace de guía todavía', () => {
    expect(getSizeGuideDisplayKind(['niños'])).toBeNull()
  })

  it('sin género reconocido no muestra ningún enlace', () => {
    expect(getSizeGuideDisplayKind([])).toBeNull()
  })
})
