import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// requestNewsletterSubscriptionAction es el único punto de entrada del
// modal "SUSCRÍBETE" (y Footer/Mi Cuenta, que comparten el mismo
// NewsletterSubscribeForm.tsx) — estos tests cubren que el nombre viaja
// desde el FormData hasta upsertPendingNewsletterSubscription, y que
// server-side nunca se acepta una solicitud NUEVA sin nombre (requisito
// "no dejar rutas que permitan registrar una solicitud sin nombre"),
// exactamente igual que ya se exige con el email — nunca se confía
// únicamente en la validación visual del modal.
const {
  validateEmailMock,
  getNewsletterSubscriptionStatusMock,
  upsertPendingNewsletterSubscriptionMock,
  issueNewsletterConfirmationTokenMock,
  sendNewsletterConfirmationEmailMock,
  getUserMock,
} = vi.hoisted(() => ({
  validateEmailMock: vi.fn(),
  getNewsletterSubscriptionStatusMock: vi.fn(),
  upsertPendingNewsletterSubscriptionMock: vi.fn(),
  issueNewsletterConfirmationTokenMock: vi.fn(),
  sendNewsletterConfirmationEmailMock: vi.fn(),
  getUserMock: vi.fn(),
}))

vi.mock('@/lib/auth/auth_form_validation', () => ({ validateEmail: validateEmailMock }))
vi.mock('@/lib/services/newsletter_service', () => ({
  getNewsletterSubscriptionStatus: getNewsletterSubscriptionStatusMock,
  upsertPendingNewsletterSubscription: upsertPendingNewsletterSubscriptionMock,
  cancelNewsletterSubscription: vi.fn(),
}))
vi.mock('@/lib/services/newsletter_confirmation_service', () => ({
  issueNewsletterConfirmationToken: issueNewsletterConfirmationTokenMock,
  consumeNewsletterConfirmationToken: vi.fn(),
  consumeNewsletterUnsubscribeToken: vi.fn(),
}))
vi.mock('@/lib/email/newsletter_email_service', () => ({ sendNewsletterConfirmationEmail: sendNewsletterConfirmationEmailMock }))
vi.mock('@/lib/auth/require_user', () => ({ requireUser: vi.fn() }))
vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ auth: { getUser: getUserMock } }),
}))

const { requestNewsletterSubscriptionAction } = await import('./newsletter_actions')

function makeFormData(fields: Partial<Record<'name' | 'email' | 'dataConsent' | 'termsConsent', string>>): FormData {
  const formData = new FormData()
  if (fields.name !== undefined) formData.set('name', fields.name)
  if (fields.email !== undefined) formData.set('email', fields.email)
  formData.set('dataConsent', fields.dataConsent ?? 'true')
  formData.set('termsConsent', fields.termsConsent ?? 'true')
  return formData
}

describe('requestNewsletterSubscriptionAction — nombre', () => {
  beforeEach(() => {
    getUserMock.mockResolvedValue({ data: { user: null } })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('sin nombre -> error, nunca registra la solicitud ni envía el correo de confirmación', async () => {
    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ email: 'ana@example.com' }))

    expect(result.error).toBe('El nombre es requerido')
    expect(upsertPendingNewsletterSubscriptionMock).not.toHaveBeenCalled()
    expect(sendNewsletterConfirmationEmailMock).not.toHaveBeenCalled()
  })

  it('nombre solo espacios -> tratado igual que sin nombre', async () => {
    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: '   ', email: 'ana@example.com' }))

    expect(result.error).toBe('El nombre es requerido')
    expect(upsertPendingNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })

  it('nombre + email válidos -> el nombre se guarda junto con el email en newsletter_subscribers', async () => {
    validateEmailMock.mockReturnValue(undefined)
    getNewsletterSubscriptionStatusMock.mockResolvedValue(null)
    issueNewsletterConfirmationTokenMock.mockResolvedValue('token-abc')
    sendNewsletterConfirmationEmailMock.mockResolvedValue({ ok: true })

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(result.error).toBeUndefined()
    expect(upsertPendingNewsletterSubscriptionMock).toHaveBeenCalledWith('ana@example.com', 'Johan', null)
  })

  it('email ya confirmado -> respuesta genérica sin tocar upsertPendingNewsletterSubscription (idempotente, ni con nombre distinto)', async () => {
    validateEmailMock.mockReturnValue(undefined)
    getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(result.error).toBeUndefined()
    expect(upsertPendingNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })
})
