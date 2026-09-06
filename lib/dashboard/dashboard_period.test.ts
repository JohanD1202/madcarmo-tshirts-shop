import { describe, expect, it } from 'vitest'
import {
  DASHBOARD_PERIODS,
  isDashboardPeriod,
  resolveDashboardRange,
} from './dashboard_period'

describe('isDashboardPeriod', () => {
  it('acepta solo los 4 períodos válidos', () => {
    expect(DASHBOARD_PERIODS).toEqual(['hoy', '7d', '30d', '90d'])
    for (const p of DASHBOARD_PERIODS) expect(isDashboardPeriod(p)).toBe(true)
  })

  it('rechaza cualquier otro valor', () => {
    for (const v of ['', '1d', 'year', null, undefined, 7, {}]) {
      expect(isDashboardPeriod(v)).toBe(false)
    }
  })
})

describe('resolveDashboardRange', () => {
  const now = new Date('2026-09-06T15:30:00.000Z') // 10:30 en Bogotá

  it('7d/30d/90d: ventana actual de N días y ventana anterior de la MISMA longitud', () => {
    for (const [period, days] of [
      ['7d', 7],
      ['30d', 30],
      ['90d', 90],
    ] as const) {
      const r = resolveDashboardRange(period, now)
      const currentMs = new Date(r.now).getTime() - new Date(r.currentStart).getTime()
      const prevMs = new Date(r.previousEnd).getTime() - new Date(r.previousStart).getTime()
      expect(currentMs).toBe(days * 24 * 60 * 60 * 1000)
      expect(prevMs).toBe(currentMs)
      expect(r.previousEnd).toBe(r.currentStart)
      expect(r.bucket).toBe('day')
    }
  })

  it('hoy: la ventana actual arranca a las 00:00 de Bogotá (05:00 UTC)', () => {
    const r = resolveDashboardRange('hoy', now)
    expect(r.currentStart).toBe('2026-09-06T05:00:00.000Z')
    expect(r.bucket).toBe('hour')
    // ventana anterior: mismo tamaño que lo transcurrido de hoy, terminando a las 00:00
    const elapsed = new Date(r.now).getTime() - new Date(r.currentStart).getTime()
    expect(new Date(r.previousEnd).getTime() - new Date(r.previousStart).getTime()).toBe(elapsed)
    expect(r.previousEnd).toBe(r.currentStart)
  })

  it('nunca produce ventanas de longitud negativa aunque "now" caiga antes del inicio del día', () => {
    const earlyBogota = new Date('2026-09-06T05:00:00.000Z') // justo 00:00 Bogotá
    const r = resolveDashboardRange('hoy', earlyBogota)
    expect(new Date(r.now).getTime()).toBeGreaterThanOrEqual(new Date(r.currentStart).getTime())
  })
})
