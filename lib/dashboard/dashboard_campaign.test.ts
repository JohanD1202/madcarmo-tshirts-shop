import { describe, expect, it } from 'vitest'
import { buildActiveCampaignSummary, campaignDaysRemaining } from './dashboard_campaign'
import type { DashboardOrder } from './dashboard_types'
import type { Campaign } from '@/types/database'

function campaign(partial: Partial<Campaign> = {}): Campaign {
  return {
    id: 'c1',
    name: 'Halloween',
    campaign_type: 'halloween',
    starts_at: '2026-10-20T00:00:00.000Z',
    ends_at: '2026-10-31T23:59:00.000Z',
    countdown_text: null,
    is_active: true,
    countdown_bg_color: null,
    countdown_text_color: null,
    hero_title: null,
    hero_subtitle: null,
    created_at: '2026-10-01T00:00:00.000Z',
    updated_at: '2026-10-01T00:00:00.000Z',
    ...partial,
  }
}

function order(id: string, createdAt: string, total: number, status: DashboardOrder['status'] = 'confirmed'): DashboardOrder {
  return { id, createdAt, total, status, customerKey: `doc:${id}` }
}

describe('campaignDaysRemaining', () => {
  it('redondea hacia arriba los días que faltan', () => {
    expect(campaignDaysRemaining({ ends_at: '2026-10-31T00:00:00.000Z' }, new Date('2026-10-28T12:00:00.000Z'))).toBe(3)
  })
  it('0 si ya terminó; null si no tiene fecha de fin', () => {
    expect(campaignDaysRemaining({ ends_at: '2026-10-01T00:00:00.000Z' }, new Date('2026-10-28T00:00:00.000Z'))).toBe(0)
    expect(campaignDaysRemaining({ ends_at: null }, new Date())).toBeNull()
  })
})

describe('buildActiveCampaignSummary', () => {
  const now = new Date('2026-10-28T12:00:00.000Z')

  it('suma solo las ventas desde el inicio de la campaña y compara con la ventana anterior', () => {
    const current = [
      order('a', '2026-10-19T10:00:00.000Z', 1_000_000), // antes de starts_at -> no cuenta
      order('b', '2026-10-21T10:00:00.000Z', 800_000),
      order('c', '2026-10-25T10:00:00.000Z', 440_000),
      order('d', '2026-10-25T11:00:00.000Z', 999_000, 'cancelled'), // cancelado -> no cuenta
    ]
    const previous = [order('p', '2026-10-22T10:00:00.000Z', 1_240_000)]

    const summary = buildActiveCampaignSummary(campaign(), 'Halloween', current, previous, now)

    expect(summary.revenue).toBe(1_240_000)
    expect(summary.orders).toBe(2)
    expect(summary.daysRemaining).toBe(4)
    expect(summary.deltaPct).toBeCloseTo(0)
    expect(summary.name).toBe('Halloween')
    expect(summary.campaignTypeLabel).toBe('Halloween')
  })

  it('ventana anterior sin ventas de campaña: deltaPct null (no Infinity)', () => {
    const summary = buildActiveCampaignSummary(
      campaign(),
      'Halloween',
      [order('b', '2026-10-21T10:00:00.000Z', 500_000)],
      [],
      now
    )
    expect(summary.deltaPct).toBeNull()
  })
})
