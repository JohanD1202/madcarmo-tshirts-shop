import { afterEach, describe, expect, it, vi } from 'vitest'

const {
  validateEmailMock,
  getNewsletterSubscriptionStatusMock,
  hasPaidOrderForEmailMock,
  getNewsletterDiscountPercentageMock,
} = vi.hoisted(() => ({
  validateEmailMock: vi.fn(),
  getNewsletterSubscriptionStatusMock: vi.fn(),
  hasPaidOrderForEmailMock: vi.fn(),
  getNewsletterDiscountPercentageMock: vi.fn(),
}))

vi.mock('@/lib/auth/auth_form_validation', () => ({ validateEmail: validateEmailMock }))
vi.mock('@/lib/services/newsletter_service', () => ({
  getNewsletterSubscriptionStatus: getNewsletterSubscriptionStatusMock,
  upsertPendingNewsletterSubscription: vi.fn(),
  cancelNewsletterSubscription: vi.fn(),
}))
vi.mock('@/lib/services/orders_service', () => ({ hasPaidOrderForEmail: hasPaidOrderForEmailMock }))
vi.mock('@/lib/services/newsletter_settings_service', () => ({ getNewsletterDiscountPercentage: getNewsletterDiscountPercentageMock }))
vi.mock('@/lib/services/newsletter_confirmation_service', () => ({
  issueNewsletterConfirmationToken: vi.fn(),
  consumeNewsletterConfirmationToken: vi.fn(),
  consumeNewsletterUnsubscribeToken: vi.fn(),
}))
vi.mock('@/lib/email/newsletter_email_service', () => ({ sendNewsletterConfirmationEmail: vi.fn() }))
vi.mock('@/lib/auth/require_user', () => ({ requireUser: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({ createClient: vi.fn() }))

const { getNewsletterCheckoutBenefitAction } = await import('./newsletter_actions')

// Vista previa (no autoritativa) del descuento de primera compra del
// Newsletter mostrada en el checkout — la verificación real y definitiva
// vuelve a correr dentro de create_checkout_order (RPC), pero esta acción
// decide qué se le MUESTRA al comprador antes de pagar, y el requisito
// explícito es "nunca un descuento ficticio" — de ahí el valor de cubrir
// exactamente los 3 criterios que la vuelven elegible o no.
describe('getNewsletterCheckoutBenefitAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('correo inválido -> no elegible, sin consultar nada más', async () => {
    validateEmailMock.mockReturnValue('Ingresa un correo electrónico válido')

    const result = await getNewsletterCheckoutBenefitAction('no-es-un-correo')

    expect(result).toEqual({ eligible: false, percentage: 0 })
    expect(getNewsletterSubscriptionStatusMock).not.toHaveBeenCalled()
    expect(hasPaidOrderForEmailMock).not.toHaveBeenCalled()
  })

  it('newsletter confirmado + sin compra previa -> elegible, con el % vigente', async () => {
    validateEmailMock.mockReturnValue(undefined)
    getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')
    hasPaidOrderForEmailMock.mockResolvedValue(false)
    getNewsletterDiscountPercentageMock.mockResolvedValue(10)

    const result = await getNewsletterCheckoutBenefitAction('ana@example.com')

    expect(result).toEqual({ eligible: true, percentage: 10 })
  })

  it('newsletter NO confirmado (pending) -> no elegible aunque nunca haya comprado', async () => {
    validateEmailMock.mockReturnValue(undefined)
    getNewsletterSubscriptionStatusMock.mockResolvedValue('pending')
    hasPaidOrderForEmailMock.mockResolvedValue(false)
    getNewsletterDiscountPercentageMock.mockResolvedValue(10)

    const result = await getNewsletterCheckoutBenefitAction('ana@example.com')

    expect(result.eligible).toBe(false)
  })

  it('correo sin ninguna suscripción (status "none") -> no elegible', async () => {
    validateEmailMock.mockReturnValue(undefined)
    getNewsletterSubscriptionStatusMock.mockResolvedValue('none')
    hasPaidOrderForEmailMock.mockResolvedValue(false)
    getNewsletterDiscountPercentageMock.mockResolvedValue(10)

    const result = await getNewsletterCheckoutBenefitAction('nadie@example.com')

    expect(result.eligible).toBe(false)
  })

  it('confirmado pero YA tiene una compra aprobada -> no elegible (el beneficio es solo de primera compra)', async () => {
    validateEmailMock.mockReturnValue(undefined)
    getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')
    hasPaidOrderForEmailMock.mockResolvedValue(true)
    getNewsletterDiscountPercentageMock.mockResolvedValue(10)

    const result = await getNewsletterCheckoutBenefitAction('ana@example.com')

    expect(result).toEqual({ eligible: false, percentage: 10 })
  })
})
