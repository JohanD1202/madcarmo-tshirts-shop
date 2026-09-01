import { describe, expect, it } from 'vitest'
import { formatRadicado, isValidRadicado, RADICADO_PREFIX } from './pqrsf_radicado'

// El radicado real lo genera Postgres (SEQUENCE pqrsf_radicado_seq + trigger
// pqrsf_set_radicado, ver 20261007000000_pqrsf_system.sql y el cambio de
// prefijo en 20261008000000): una secuencia es atómica ante inserciones
// concurrentes, así que dos solicitudes simultáneas NUNCA obtienen el mismo
// número y el frontend nunca decide el siguiente. Estos tests cubren el
// ESPEJO del formato en JS (formatRadicado), que debe coincidir carácter a
// carácter con 'PQRSF-MDC-' || lpad(nextval(...)::text, 4, '0').

describe('formatRadicado', () => {
  it('el primer radicado es PQRSF-MDC-0001', () => {
    expect(formatRadicado(1)).toBe('PQRSF-MDC-0001')
  })

  it('el segundo radicado es PQRSF-MDC-0002', () => {
    expect(formatRadicado(2)).toBe('PQRSF-MDC-0002')
  })

  it('rellena a 4 dígitos con ceros a la izquierda', () => {
    expect(formatRadicado(42)).toBe('PQRSF-MDC-0042')
    expect(formatRadicado(999)).toBe('PQRSF-MDC-0999')
    expect(formatRadicado(1000)).toBe('PQRSF-MDC-1000')
  })

  it('no trunca cuando el contador supera 9999 (igual que lpad de Postgres)', () => {
    expect(formatRadicado(12345)).toBe('PQRSF-MDC-12345')
  })

  it('usa el prefijo compartido', () => {
    expect(formatRadicado(7).startsWith(RADICADO_PREFIX)).toBe(true)
    expect(RADICADO_PREFIX).toBe('PQRSF-MDC-')
  })

  it('rechaza valores de secuencia inválidos', () => {
    expect(() => formatRadicado(0)).toThrow()
    expect(() => formatRadicado(-1)).toThrow()
    expect(() => formatRadicado(1.5)).toThrow()
  })
})

describe('isValidRadicado', () => {
  it('acepta el formato nuevo PQRSF-MDC-XXXX', () => {
    expect(isValidRadicado('PQRSF-MDC-0001')).toBe(true)
    expect(isValidRadicado('  PQRSF-MDC-1234  ')).toBe(true)
    expect(isValidRadicado('PQRSF-MDC-100000')).toBe(true)
  })

  it('sigue aceptando radicados históricos con el prefijo antiguo PQRS-MDC-XXXX', () => {
    // La migración 20261008000000 NO reescribe radicados ya emitidos: la
    // consulta pública de estado debe poder validarlos.
    expect(isValidRadicado('PQRS-MDC-0001')).toBe(true)
    expect(isValidRadicado('  PQRS-MDC-0042  ')).toBe(true)
  })

  it('rechaza formatos que no correspondan', () => {
    expect(isValidRadicado('PQRSF-MDC-1')).toBe(false)
    expect(isValidRadicado('PQRS-MDC-1')).toBe(false)
    expect(isValidRadicado('MDC-0001')).toBe(false)
    expect(isValidRadicado('PQRSF-MDC-ABCD')).toBe(false)
    expect(isValidRadicado('PQRSFF-MDC-0001')).toBe(false)
    expect(isValidRadicado('')).toBe(false)
  })
})
