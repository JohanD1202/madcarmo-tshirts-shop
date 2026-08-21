import { describe, expect, it } from 'vitest'
import { resolveColor } from './useReferenceSlots'

// resolveColor decide qué color queda seleccionado para una camiseta del
// combo cada vez que cambian sus colores reales disponibles (al resolver una
// referencia nueva, o al confirmar los colores de un item ya guardado al
// editar) — ver ComboProductsPicker.tsx / TshirtColorPicker. Nunca elige un
// color arbitrariamente entre varias opciones (regla de negocio: "si tiene
// varios colores, NO seleccionar uno en silencio").
describe('resolveColor', () => {
  it('un único color real disponible -> se preselecciona automáticamente', () => {
    expect(resolveColor(null, ['negro'])).toBe('negro')
  })

  it('varios colores disponibles y ningún color previo -> null, nunca elige uno arbitrariamente', () => {
    expect(resolveColor(null, ['negro', 'blanco', 'gris'])).toBeNull()
  })

  it('ningún color real disponible -> null (la camiseta no puede configurarse para el combo)', () => {
    expect(resolveColor(null, [])).toBeNull()
    expect(resolveColor('negro', [])).toBeNull()
  })

  it('color previo sigue siendo una opción real -> se conserva (no se pisa una elección ya hecha)', () => {
    expect(resolveColor('blanco', ['negro', 'blanco', 'gris'])).toBe('blanco')
  })

  it('color previo ya no es una opción real (ej. la variante fue eliminada) -> se descarta', () => {
    expect(resolveColor('rosado', ['negro', 'blanco'])).toBeNull()
  })

  it('color previo inválido pero ahora solo queda una opción real -> se preselecciona esa, no se conserva el inválido', () => {
    expect(resolveColor('rosado', ['negro'])).toBe('negro')
  })
})
