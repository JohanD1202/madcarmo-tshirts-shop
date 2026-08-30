import { describe, expect, it } from 'vitest'
import { formatRadicado, isValidRadicado, RADICADO_PREFIX } from './pqrsf_radicado'

// El radicado real lo genera Postgres (SEQUENCE pqrsf_radicado_seq +
// trigger pqrsf_set_radicado, ver 20261007000000_pqrsf_system.sql): una
// secuencia es atómica ante inserciones concurrentes, así que dos
// solicitudes simultáneas NUNCA obtienen el mismo número y el frontend
// nunca decide el siguiente. Estos tests cubren el ESPEJO del formato en
// JS (formatRadicado), que debe coincidir carácter a carácter con
// 'PQRS-MDC-' || lpad(nextval(...)::text, 4, '0').

describe('formatRadicado', () => {
  it('el primer radicado es PQRS-MDC-0001', () => {
    expect(formatRadicado(1)).toBe('PQRS-MDC-0001')
  })

  it('el segundo radicado es PQRS-MDC-0002', () => {
    expect(formatRadicado(2)).toBe('PQRS-MDC-0002')
  })

  it('rellena a 4 dígitos con ceros a la izquierda', () => {
    expect(formatRadicado(42)).toBe('PQRS-MDC-0042')
    expect(formatRadicado(999)).toBe('PQRS-MDC-0999')
    expect(formatRadicado(1000)).toBe('PQRS-MDC-1000')
  })

  it('no trunca cuando el contador supera 9999 (igual que lpad de Postgres)', () => {
    expect(formatRadicado(12345)).toBe('PQRS-MDC-12345')
  })

  it('usa el prefijo compartido', () => {
    expect(formatRadicado(7).startsWith(RADICADO_PREFIX)).toBe(true)
  })

  it('rechaza valores de secuencia inválidos', () => {
    expect(() => formatRadicado(0)).toThrow()
    expect(() => formatRadicado(-1)).toThrow()
    expect(() => formatRadicado(1.5)).toThrow()
  })
})

describe('isValidRadicado', () => {
  it('acepta el formato PQRS-MDC-XXXX', () => {
    expect(isValidRadicado('PQRS-MDC-0001')).toBe(true)
    expect(isValidRadicado('  PQRS-MDC-1234  ')).toBe(true)
    expect(isValidRadicado('PQRS-MDC-100000')).toBe(true)
  })

  it('rechaza formatos que no correspondan', () => {
    expect(isValidRadicado('PQRS-MDC-1')).toBe(false)
    expect(isValidRadicado('MDC-0001')).toBe(false)
    expect(isValidRadicado('PQRS-MDC-ABCD')).toBe(false)
    expect(isValidRadicado('')).toBe(false)
  })
})
