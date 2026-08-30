import { describe, expect, it } from 'vitest'
import { bogotaParts } from '@/lib/utils/bogota_time'
import {
  calculatePqrsfDeadline,
  getPqrsfDeadlineInfo,
  pqrsfDeadlineFilterRange,
  PQRSF_DEADLINE_BUSINESS_DAYS,
} from './pqrsf_deadline'

// Fechas de referencia (hora de Bogotá, UTC-5):
//   2026-08-03 = lunes ... 2026-08-07 = viernes ... 2026-08-24 = lunes
// Sumar 15 días hábiles a partir del lunes 3 de agosto cae el lunes 24.

const CREATED = '2026-08-03T12:00:00-05:00' // lunes 3 ago, 12:00 Bogotá

describe('calculatePqrsfDeadline', () => {
  it('suma 15 días hábiles (no calendario) conservando la hora de creación', () => {
    const deadline = calculatePqrsfDeadline(CREATED)
    const p = bogotaParts(deadline)
    expect([p.year, p.month, p.day]).toEqual([2026, 8, 24]) // lunes 24 ago
    expect([p.hours, p.minutes]).toEqual([12, 0]) // misma hora de creación
  })

  it('conserva minutos y segundos exactos', () => {
    const p = bogotaParts(calculatePqrsfDeadline('2026-08-03T23:12:45-05:00'))
    expect([p.day, p.hours, p.minutes, p.seconds]).toEqual([24, 23, 12, 45])
  })

  it('la constante del plazo es 15', () => {
    expect(PQRSF_DEADLINE_BUSINESS_DAYS).toBe(15)
  })
})

describe('getPqrsfDeadlineInfo — semáforo', () => {
  it('recién creada: 15 días hábiles restantes -> verde', () => {
    const info = getPqrsfDeadlineInfo(CREATED, CREATED)
    expect(info.businessDaysRemaining).toBe(15)
    expect(info.level).toBe('green')
    expect(info.isOverdue).toBe(false)
  })

  it('10 días hábiles restantes -> verde (10–15)', () => {
    const info = getPqrsfDeadlineInfo(CREATED, '2026-08-10T12:00:00-05:00')
    expect(info.businessDaysRemaining).toBe(10)
    expect(info.level).toBe('green')
  })

  it('7 días hábiles restantes -> anaranjado (5–10)', () => {
    const info = getPqrsfDeadlineInfo(CREATED, '2026-08-13T12:00:00-05:00')
    expect(info.businessDaysRemaining).toBe(7)
    expect(info.level).toBe('orange')
  })

  it('3 días hábiles restantes -> rojo (0–5)', () => {
    const info = getPqrsfDeadlineInfo(CREATED, '2026-08-19T12:00:00-05:00')
    expect(info.businessDaysRemaining).toBe(3)
    expect(info.level).toBe('red')
  })

  it('pasado el plazo -> vencido (rojo), 0 días restantes', () => {
    const info = getPqrsfDeadlineInfo(CREATED, '2026-08-25T12:00:00-05:00')
    expect(info.isOverdue).toBe(true)
    expect(info.level).toBe('overdue')
    expect(info.businessDaysRemaining).toBe(0)
  })

  it('justo después de la hora límite del propio día del plazo -> vencido', () => {
    const info = getPqrsfDeadlineInfo(CREATED, '2026-08-24T13:00:00-05:00')
    expect(info.isOverdue).toBe(true)
    expect(info.level).toBe('overdue')
  })
})

describe('pqrsfDeadlineFilterRange — coherente con el semáforo', () => {
  it('"10-15" es solo un límite inferior de created_at', () => {
    const range = pqrsfDeadlineFilterRange('10-15', '2026-08-10T12:00:00-05:00')
    expect(range.gte).toBeDefined()
    expect(range.lt).toBeUndefined()
  })

  it('"vencidas" es solo un límite superior de created_at', () => {
    const range = pqrsfDeadlineFilterRange('vencidas', '2026-08-19T12:00:00-05:00')
    expect(range.lt).toBeDefined()
    expect(range.gte).toBeUndefined()
  })

  it('una PQRSF que el semáforo marca ROJA cae dentro del rango "0-5"', () => {
    const now = '2026-08-19T12:00:00-05:00'
    // CREATED evaluada en `now` da nivel 'red' (ver test de arriba).
    expect(getPqrsfDeadlineInfo(CREATED, now).level).toBe('red')

    const { gte, lt } = pqrsfDeadlineFilterRange('0-5', now)
    expect(gte).toBeDefined()
    expect(lt).toBeDefined()
    expect(new Date(CREATED).getTime()).toBeGreaterThanOrEqual(new Date(gte as string).getTime())
    expect(new Date(CREATED).getTime()).toBeLessThan(new Date(lt as string).getTime())
  })

  it('una PQRSF que el semáforo marca VERDE cae dentro del rango "10-15"', () => {
    const now = '2026-08-10T12:00:00-05:00'
    expect(getPqrsfDeadlineInfo(CREATED, now).level).toBe('green')

    const { gte } = pqrsfDeadlineFilterRange('10-15', now)
    expect(new Date(CREATED).getTime()).toBeGreaterThanOrEqual(new Date(gte as string).getTime())
  })

  it('los cuatro buckets particionan la línea de tiempo sin huecos', () => {
    const now = '2026-09-15T12:00:00-05:00'
    const green = pqrsfDeadlineFilterRange('10-15', now)
    const orange = pqrsfDeadlineFilterRange('5-10', now)
    const red = pqrsfDeadlineFilterRange('0-5', now)
    const overdue = pqrsfDeadlineFilterRange('vencidas', now)

    expect(orange.lt).toBe(green.gte) // frontera verde/anaranjado
    expect(red.lt).toBe(orange.gte) // frontera anaranjado/rojo
    expect(overdue.lt).toBe(red.gte) // frontera rojo/vencidas
  })
})
