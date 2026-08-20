import { describe, expect, it } from 'vitest'
import { getCampaignStatus, getCampaignCountdownText } from './campaign_status'
import type { Campaign } from '@/types/database'

function datedCampaign(overrides: Partial<Campaign> = {}): Pick<Campaign, 'campaign_type' | 'starts_at' | 'ends_at'> {
  return {
    campaign_type: 'navidad',
    starts_at: '2026-12-01T00:00:00.000Z',
    ends_at: '2026-12-25T23:59:59.000Z',
    ...overrides,
  }
}

describe('getCampaignStatus', () => {
  it('campañas con fecha siguen derivando el estado de starts_at/ends_at', () => {
    const campaign = datedCampaign()
    expect(getCampaignStatus(campaign, new Date('2026-11-01T00:00:00.000Z'))).toBe('scheduled')
    expect(getCampaignStatus(campaign, new Date('2026-12-10T00:00:00.000Z'))).toBe('active')
    expect(getCampaignStatus(campaign, new Date('2027-01-01T00:00:00.000Z'))).toBe('ended')
  })

  it('"normal" siempre es "active", sin importar la fecha, aunque starts_at/ends_at sean NULL', () => {
    const normalCampaign = { campaign_type: 'normal' as const, starts_at: null, ends_at: null }
    expect(getCampaignStatus(normalCampaign, new Date('2020-01-01T00:00:00.000Z'))).toBe('active')
    expect(getCampaignStatus(normalCampaign, new Date('2099-01-01T00:00:00.000Z'))).toBe('active')
  })
})

describe('getCampaignCountdownText', () => {
  it('usa countdown_text si está definido', () => {
    const campaign = { name: 'Navidad 2026', countdown_text: 'Últimos días' } as Campaign
    expect(getCampaignCountdownText(campaign)).toBe('Últimos días')
  })

  it('cae al nombre de la campaña si countdown_text es NULL/vacío', () => {
    const campaign = { name: 'Navidad 2026', countdown_text: null } as Campaign
    expect(getCampaignCountdownText(campaign)).toBe('Navidad 2026')
  })
})
