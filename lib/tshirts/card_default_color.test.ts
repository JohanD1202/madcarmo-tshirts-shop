import { describe, expect, it } from 'vitest'
import { pickCardDefaultColor } from './card_default_color'

describe('pickCardDefaultColor', () => {
  it('Negro solamente → Negro', () => {
    expect(pickCardDefaultColor(['Negro'])).toBe('negro')
  })

  it('Negro + cualquier otro → Negro (sin importar el orden)', () => {
    expect(pickCardDefaultColor(['Rojo', 'Negro', 'Azul'])).toBe('negro')
    expect(pickCardDefaultColor(['Negro', 'Blanco'])).toBe('negro')
  })

  it('un único color distinto de Negro → ese color', () => {
    expect(pickCardDefaultColor(['Amarillo'])).toBe('amarillo')
    expect(pickCardDefaultColor(['Azul'])).toBe('azul')
    expect(pickCardDefaultColor(['Crema'])).toBe('crema')
  })

  it('varios colores sin Negro pero con Blanco → Blanco', () => {
    expect(pickCardDefaultColor(['Blanco', 'Rojo', 'Azul'])).toBe('blanco')
  })

  it('varios colores sin Negro ni Blanco pero con Crema → Crema', () => {
    expect(pickCardDefaultColor(['Crema', 'Rojo', 'Azul'])).toBe('crema')
  })

  it('varios colores sin Negro, Blanco ni Crema → alguno de los disponibles', () => {
    const options = ['Rojo', 'Azul', 'Verde']
    const result = pickCardDefaultColor(options)
    expect(options.map((c) => c.toLowerCase())).toContain(result)
  })

  it('sin colores válidos → null, sin romper', () => {
    expect(pickCardDefaultColor([])).toBeNull()
  })

  it('ignora mayúsculas/espacios al comparar (mismo color con distinto casing no cuenta dos veces)', () => {
    expect(pickCardDefaultColor(['negro', 'Negro', ' NEGRO '])).toBe('negro')
    expect(pickCardDefaultColor(['Blanco', ' blanco '])).toBe('blanco')
  })
})
