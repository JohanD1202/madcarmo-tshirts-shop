import { describe, expect, it } from 'vitest'
import { SIZE_ORDER, DEFAULT_SIZE, compareSizes, pickDefaultSize } from './size_order'

describe('SIZE_ORDER', () => {
  it('empieza en XS, seguida de las tallas existentes en su orden actual', () => {
    expect(SIZE_ORDER).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL'])
  })

  it('DEFAULT_SIZE es siempre la primera talla de SIZE_ORDER', () => {
    expect(DEFAULT_SIZE).toBe('XS')
    expect(DEFAULT_SIZE).toBe(SIZE_ORDER[0])
  })
})

describe('compareSizes', () => {
  it('ordena XS antes que el resto de tallas', () => {
    const sizes = ['L', 'XS', 'M', 'XXL', 'S', 'XL']
    expect([...sizes].sort(compareSizes)).toEqual(['XS', 'S', 'M', 'L', 'XL', 'XXL'])
  })

  it('deja las tallas desconocidas al final, sin romper el orden del resto', () => {
    const sizes = ['M', 'raro', 'XS']
    expect([...sizes].sort(compareSizes)).toEqual(['XS', 'M', 'raro'])
  })
})

describe('pickDefaultSize', () => {
  it('elige XS cuando está disponible (Caso 1: hover -> XS seleccionada)', () => {
    const variants = [
      { size: 'S', available: true },
      { size: 'XS', available: true },
      { size: 'M', available: true },
    ]
    expect(pickDefaultSize(variants)).toBe('XS')
  })

  it('cae a la primera talla disponible si XS no existe para el producto', () => {
    const variants = [
      { size: 'L', available: true },
      { size: 'M', available: true },
    ]
    expect(pickDefaultSize(variants)).toBe('M')
  })

  it('cae a la primera talla disponible si XS existe pero está agotada', () => {
    const variants = [
      { size: 'XS', available: false },
      { size: 'S', available: true },
      { size: 'M', available: true },
    ]
    expect(pickDefaultSize(variants)).toBe('S')
  })

  it('devuelve null si ninguna variante está disponible', () => {
    const variants = [
      { size: 'XS', available: false },
      { size: 'S', available: false },
    ]
    expect(pickDefaultSize(variants)).toBeNull()
  })

  it('devuelve null si el producto no tiene variantes', () => {
    expect(pickDefaultSize([])).toBeNull()
  })
})
