import { describe, expect, it } from 'vitest'
import { normalizeDiscountCodeInput } from './useDiscountCode'

// El resto de useDiscountCode es un hook de React (useState/useTransition)
// — este proyecto no tiene configurado un entorno de render de componentes
// (ver vitest.config.mts: "sin plugin de React/JSX a propósito"), así que
// solo se prueba acá la parte de lógica pura: la normalización del campo
// (requisito 6, "el campo debe aceptar únicamente códigos en mayúsculas,
// no debe permitir escribir/pegar en minúsculas"). El resto del hook
// (aplicar/quitar/estados) se ejerce indirectamente a través de
// discount_code_actions.test.ts (la Server Action que invoca) y de la
// verificación manual del checkout.
describe('normalizeDiscountCodeInput', () => {
  it('convierte minúsculas a mayúsculas', () => {
    expect(normalizeDiscountCodeInput('madcarmo10')).toBe('MADCARMO10')
  })

  it('mixto de mayúsculas/minúsculas -> todo a mayúsculas', () => {
    expect(normalizeDiscountCodeInput('MadCarmo10')).toBe('MADCARMO10')
  })

  it('quita espacios, símbolos y cualquier caracter que no sea letra/número/guión', () => {
    expect(normalizeDiscountCodeInput('mad carmo10!@#')).toBe('MADCARMO10')
  })

  it('conserva guiones (útil para códigos futuros con formato "ABC-123")', () => {
    expect(normalizeDiscountCodeInput('abc-123')).toBe('ABC-123')
  })

  it('cadena vacía -> cadena vacía', () => {
    expect(normalizeDiscountCodeInput('')).toBe('')
  })
})
