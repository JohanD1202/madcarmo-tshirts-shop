import { describe, expect, it } from 'vitest'
import { businessDaysElapsed } from './business_days'

// Fechas de referencia (hora de Bogotá, UTC-5):
//   2026-08-03 = lunes    2026-08-07 = viernes
//   2026-08-08 = sábado   2026-08-09 = domingo   2026-08-10 = lunes

describe('businessDaysElapsed', () => {
  it('mismo día -> 0 (no cuenta el día de creación)', () => {
    expect(businessDaysElapsed('2026-08-03T12:00:00Z', '2026-08-03T20:00:00Z')).toBe(0)
  })

  it('cuenta cada día hábil en el intervalo (start, end]', () => {
    // (lun 3, vie 7] -> mar 4, mié 5, jue 6, vie 7 = 4
    expect(businessDaysElapsed('2026-08-03T12:00:00Z', '2026-08-07T12:00:00Z')).toBe(4)
  })

  it('no cuenta sábados ni domingos', () => {
    // (vie 7, lun 10] -> sáb 8 (no), dom 9 (no), lun 10 (sí) = 1
    expect(businessDaysElapsed('2026-08-07T12:00:00Z', '2026-08-10T12:00:00Z')).toBe(1)
  })

  it('cruce de fin de semana completo', () => {
    // (lun 3, lun 10] -> 4 días hábiles + fin de semana + lun 10 = 5
    expect(businessDaysElapsed('2026-08-03T12:00:00Z', '2026-08-10T12:00:00Z')).toBe(5)
  })

  it('descuenta festivos que caen en día hábil', () => {
    expect(
      businessDaysElapsed('2026-08-03T12:00:00Z', '2026-08-07T12:00:00Z', {
        holidays: ['2026-08-05'],
      })
    ).toBe(3)
  })

  it('un festivo en fin de semana no cambia nada', () => {
    expect(
      businessDaysElapsed('2026-08-07T12:00:00Z', '2026-08-10T12:00:00Z', {
        holidays: ['2026-08-08'],
      })
    ).toBe(1)
  })

  it('usa la fecha de PARED de Bogotá, no UTC', () => {
    // 2026-08-04T02:00:00Z = 2026-08-03 21:00 en Bogotá -> sigue siendo lunes 3
    expect(businessDaysElapsed('2026-08-03T12:00:00Z', '2026-08-04T02:00:00Z')).toBe(0)
  })

  it('end anterior o igual a start -> 0', () => {
    expect(businessDaysElapsed('2026-08-10T12:00:00Z', '2026-08-03T12:00:00Z')).toBe(0)
  })

  it('sin `end` usa la fecha actual; un start futuro da 0', () => {
    const future = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString()
    expect(businessDaysElapsed(future)).toBe(0)
  })

  it('sin `end` devuelve un entero no negativo', () => {
    const result = businessDaysElapsed('2026-01-01T12:00:00Z')
    expect(Number.isInteger(result)).toBe(true)
    expect(result).toBeGreaterThanOrEqual(0)
  })
})
