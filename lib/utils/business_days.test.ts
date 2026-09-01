import { describe, expect, it } from 'vitest'
import { addBusinessDays, businessDaysElapsed } from './business_days'
import { bogotaParts } from './bogota_time'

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

describe('addBusinessDays', () => {
  it('salta el fin de semana al sumar (viernes + 1 día hábil = lunes)', () => {
    const p = bogotaParts(addBusinessDays('2026-08-07T12:00:00-05:00', 1)) // vie 7 ago
    expect([p.year, p.month, p.day]).toEqual([2026, 8, 10]) // lun 10 ago
  })

  it('conserva la hora de pared de Bogotá del instante original', () => {
    const p = bogotaParts(addBusinessDays('2026-08-03T09:30:15-05:00', 15))
    expect([p.day, p.hours, p.minutes, p.seconds]).toEqual([24, 9, 30, 15])
  })

  it('resta días hábiles con `n` negativo (inverso exacto de la suma)', () => {
    const forward = addBusinessDays('2026-08-03T12:00:00-05:00', 15) // -> lun 24 ago
    const back = addBusinessDays(forward, -15)
    const p = bogotaParts(back)
    expect([p.year, p.month, p.day, p.hours, p.minutes]).toEqual([2026, 8, 3, 12, 0])
  })

  it('n = 0 devuelve el mismo instante', () => {
    const iso = '2026-08-05T08:00:00-05:00'
    expect(new Date(addBusinessDays(iso, 0)).getTime()).toBe(new Date(iso).getTime())
  })

  it('descuenta festivos al sumar', () => {
    // vie 7 ago + 1 hábil sería lun 10; si lun 10 es festivo, cae mar 11.
    const p = bogotaParts(addBusinessDays('2026-08-07T12:00:00-05:00', 1, { holidays: ['2026-08-10'] }))
    expect([p.month, p.day]).toEqual([8, 11])
  })
})
