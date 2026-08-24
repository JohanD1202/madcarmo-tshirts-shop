import { describe, expect, it } from 'vitest'
import { maskDocumentMiddle } from './mask_personal_data'

// maskDocumentMiddle: regla de enmascarado pedida específicamente para el
// documento del Cliente/comprador en la Card "Cliente" de /rastrear-pedido
// (ver OrderTrackingResult.tsx) — distinta de maskDocument (usada para el
// Destinatario, sin cambios), que solo revela los últimos 4. El teléfono
// del Cliente reutiliza maskPhone tal cual (mismo criterio que el
// Destinatario: primeros 3 + últimos 2, ver mask_personal_data.ts), así que
// no necesita una función propia.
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
