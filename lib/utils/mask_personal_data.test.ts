import { describe, expect, it } from 'vitest'
import { maskPhonePrefixOnly, maskDocumentMiddle } from './mask_personal_data'

// maskPhonePrefixOnly/maskDocumentMiddle: reglas de enmascarado pedidas
// específicamente para la Card "Cliente" de /rastrear-pedido (ver
// OrderTrackingResult.tsx) — distintas de maskPhone/maskDocument (usadas
// para el Destinatario, sin cambios), que sí revelan un tramo final.
describe('maskPhonePrefixOnly', () => {
  it('muestra los primeros 3 dígitos y oculta TODO el resto', () => {
    expect(maskPhonePrefixOnly('3009998877')).toBe('300*******')
  })

  it('null/vacío pasa igual (nada que enmascarar)', () => {
    expect(maskPhonePrefixOnly(null)).toBeNull()
  })

  it('recorta espacios antes de enmascarar', () => {
    expect(maskPhonePrefixOnly('  3001234567  ')).toBe('300*******')
  })

  it('3 caracteres o menos se enmascara completo (no hay nada que ocultar después del prefijo)', () => {
    expect(maskPhonePrefixOnly('300')).toBe('***')
    expect(maskPhonePrefixOnly('30')).toBe('**')
  })
})

describe('maskDocumentMiddle', () => {
  it('muestra los primeros 4 y los últimos 2, oculta el medio', () => {
    expect(maskDocumentMiddle('1234567890')).toBe('1234****90')
  })

  it('null/vacío pasa igual', () => {
    expect(maskDocumentMiddle(null)).toBeNull()
  })

  it('6 caracteres o menos se enmascara completo (4+2 no deja nada intermedio por ocultar)', () => {
    expect(maskDocumentMiddle('123456')).toBe('******')
    expect(maskDocumentMiddle('12')).toBe('**')
  })

  it('recorta espacios antes de enmascarar', () => {
    expect(maskDocumentMiddle('  900123456  ')).toBe('9001***56')
  })
})
