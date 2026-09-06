import { describe, expect, it, vi } from 'vitest'

// promotions_service.ts importa @/lib/supabase/server (que a su vez usa
// next/headers). Igual que combos_service.test.ts, se mockea el cliente en
// el límite — estos tests solo ejercitan isPromotionInEffect, que es una
// función PURA (no toca Supabase).
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({}),
}))

const { isPromotionInEffect } = await import('./promotions_service')

const NOW = new Date('2026-09-06T12:00:00.000Z')

describe('isPromotionInEffect', () => {
  it('inactiva (active=false): nunca está vigente, aunque las fechas cuadren', () => {
    expect(
      isPromotionInEffect(
        { active: false, starts_at: '2026-09-01T00:00:00.000Z', ends_at: '2026-12-01T00:00:00.000Z' },
        NOW
      )
    ).toBe(false)
  })

  it('activa y sin fechas: vigente', () => {
    expect(isPromotionInEffect({ active: true, starts_at: null, ends_at: null }, NOW)).toBe(true)
  })

  it('activa pero programada para el futuro: aún no vigente', () => {
    expect(
      isPromotionInEffect({ active: true, starts_at: '2026-10-01T00:00:00.000Z', ends_at: null }, NOW)
    ).toBe(false)
  })

  it('activa pero ya vencida: no vigente', () => {
    expect(
      isPromotionInEffect({ active: true, starts_at: null, ends_at: '2026-09-01T00:00:00.000Z' }, NOW)
    ).toBe(false)
  })

  it('activa y dentro de la ventana: vigente', () => {
    expect(
      isPromotionInEffect(
        { active: true, starts_at: '2026-09-01T00:00:00.000Z', ends_at: '2026-09-30T00:00:00.000Z' },
        NOW
      )
    ).toBe(true)
  })
})
