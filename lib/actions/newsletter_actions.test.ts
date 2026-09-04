import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

// requestNewsletterSubscriptionAction es el único punto de entrada del
// modal "SUSCRÍBETE" (y Footer/Mi Cuenta, que comparten el mismo
// NewsletterSubscribeForm.tsx). Flujo definitivo (ver requisito "cambio
// del funcionamiento del Newsletter"): YA NO hay confirmación por
// correo/token — al enviar el formulario válido, el email queda
// registrado como 'confirmed' de inmediato en newsletter_subscribers Y se
// sincroniza en la misma llamada con MailerLite (email + name + grupo).
// Resend queda completamente fuera de este flujo.
const {
  validateEmailMock,
  upsertConfirmedNewsletterSubscriptionMock,
  getNewsletterSubscriptionStatusMock,
  syncNewsletterSubscriberToMailerLiteMock,
  getNewsletterDiscountPercentageMock,
  getUserMock,
  withIpRateLimitMock,
  checkRateLimitMock,
} = vi.hoisted(() => ({
  validateEmailMock: vi.fn(),
  upsertConfirmedNewsletterSubscriptionMock: vi.fn(),
  getNewsletterSubscriptionStatusMock: vi.fn(),
  syncNewsletterSubscriberToMailerLiteMock: vi.fn(),
  getNewsletterDiscountPercentageMock: vi.fn(),
  getUserMock: vi.fn(),
  withIpRateLimitMock: vi.fn(),
  checkRateLimitMock: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/security/rate_limit', () => ({
  withIpRateLimit: withIpRateLimitMock,
  checkRateLimit: checkRateLimitMock,
  RATE_LIMITED_MESSAGE: 'Demasiados intentos en poco tiempo. Espera unos minutos e inténtalo de nuevo.',
}))
vi.mock('@/lib/auth/auth_form_validation', () => ({ validateEmail: validateEmailMock }))
vi.mock('@/lib/services/newsletter_service', () => ({
  upsertConfirmedNewsletterSubscription: upsertConfirmedNewsletterSubscriptionMock,
  getNewsletterSubscriptionStatus: getNewsletterSubscriptionStatusMock,
  cancelNewsletterSubscription: vi.fn(),
}))
vi.mock('@/lib/services/newsletter_confirmation_service', () => ({
  consumeNewsletterUnsubscribeToken: vi.fn(),
}))
// getNewsletterDiscountPercentage: la ÚNICA fuente de verdad del % del
// Newsletter (misma función que Admin -> Promociones), ver requisito
// "mensaje de éxito del Newsletter" / "MailerLite — newsletter_discount".
vi.mock('@/lib/services/newsletter_settings_service', () => ({
  getNewsletterDiscountPercentage: getNewsletterDiscountPercentageMock,
}))
vi.mock('@/lib/newsletter/mailerlite_client', () => ({
  syncNewsletterSubscriberToMailerLite: syncNewsletterSubscriberToMailerLiteMock,
}))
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

describe('requestNewsletterSubscriptionAction', () => {
  beforeEach(() => {
    getUserMock.mockResolvedValue({ data: { user: null } })
    validateEmailMock.mockReturnValue(undefined)
    upsertConfirmedNewsletterSubscriptionMock.mockResolvedValue(undefined)
    getNewsletterSubscriptionStatusMock.mockResolvedValue(null)
    getNewsletterDiscountPercentageMock.mockResolvedValue(10)
    syncNewsletterSubscriberToMailerLiteMock.mockResolvedValue({ ok: true })
    withIpRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
    checkRateLimitMock.mockResolvedValue({ allowed: true, retryAfterSeconds: 0 })
  })

  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rate limit superado (Fase 2 · M6) -> error genérico, no registra ni sincroniza', async () => {
    withIpRateLimitMock.mockResolvedValue({ allowed: false, retryAfterSeconds: 1800 })

    const result = await requestNewsletterSubscriptionAction(
      {},
      makeFormData({ name: 'Ana', email: 'ana@example.com' })
    )

    expect(result.error).toContain('Demasiados intentos')
    expect(upsertConfirmedNewsletterSubscriptionMock).not.toHaveBeenCalled()
    expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
  })

  it('sin nombre -> error de validación, no registra ni sincroniza con MailerLite', async () => {
    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ email: 'ana@example.com' }))

    expect(result.error).toBe('El nombre es requerido')
    expect(upsertConfirmedNewsletterSubscriptionMock).not.toHaveBeenCalled()
    expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
  })

  it('nombre solo espacios -> tratado igual que sin nombre', async () => {
    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: '   ', email: 'ana@example.com' }))

    expect(result.error).toBe('El nombre es requerido')
    expect(upsertConfirmedNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })

  it('email con formato inválido -> error de validación, no registra ni sincroniza', async () => {
    validateEmailMock.mockReturnValue('Ingresa un correo válido')

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'no-es-un-correo' }))

    expect(result.error).toBe('Ingresa un correo válido')
    expect(upsertConfirmedNewsletterSubscriptionMock).not.toHaveBeenCalled()
    expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
  })

  it('sin autorizar tratamiento de datos -> error, no registra', async () => {
    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com', dataConsent: 'false' }))

    expect(result.error).toBeTruthy()
    expect(upsertConfirmedNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })

  it('nombre + email válidos -> registra el subscriber como confirmed inmediatamente Y sincroniza con MailerLite (incluyendo el % vigente)', async () => {
    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(result.error).toBeUndefined()
    expect(result.success).toBeTruthy()
    expect(upsertConfirmedNewsletterSubscriptionMock).toHaveBeenCalledWith('ana@example.com', 'Johan', null)
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenCalledWith('ana@example.com', 'Johan', 10)
  })

  it('el % del descuento viaja en la respuesta de la acción, tal cual lo devuelve getNewsletterDiscountPercentage (sin hardcodear, sin duplicar la config)', async () => {
    getNewsletterDiscountPercentageMock.mockResolvedValue(15)

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(result.discountPercentage).toBe(15)
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenCalledWith('ana@example.com', 'Johan', 15)
  })

  it('si Admin cambia el % (10 -> 20), la siguiente suscripción usa 20 en el mensaje Y en MailerLite, no un valor viejo cacheado', async () => {
    getNewsletterDiscountPercentageMock.mockResolvedValueOnce(10).mockResolvedValueOnce(20)

    const first = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))
    const second = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Beto', email: 'beto@example.com' }))

    expect(first.discountPercentage).toBe(10)
    expect(second.discountPercentage).toBe(20)
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenNthCalledWith(1, 'ana@example.com', 'Ana', 10)
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenNthCalledWith(2, 'beto@example.com', 'Beto', 20)
  })

  it('si getNewsletterDiscountPercentage falla, la suscripción igual se completa (dato accesorio, no bloqueante) sin enviar un % inventado', async () => {
    getNewsletterDiscountPercentageMock.mockRejectedValue(new Error('DB caída'))

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(result.error).toBeUndefined()
    expect(result.success).toBeTruthy()
    expect(result.discountPercentage).toBeUndefined()
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenCalledWith('ana@example.com', 'Johan', undefined)
  })

  it('el registro local ocurre ANTES de sincronizar con MailerLite', async () => {
    await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(upsertConfirmedNewsletterSubscriptionMock.mock.invocationCallOrder[0]).toBeLessThan(
      syncNewsletterSubscriberToMailerLiteMock.mock.invocationCallOrder[0]
    )
  })

  it('el mensaje de éxito nunca menciona "confirma tu correo" ni un paso de confirmación pendiente', async () => {
    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    const successText = (result.success ?? '').toLowerCase()
    expect(successText).not.toContain('confirma')
    expect(successText).not.toContain('revisa tu correo')
    expect(successText).not.toContain('enlace')
  })

  it('MailerLite rechaza la suscripción -> error apropiado, nunca un éxito falso', async () => {
    syncNewsletterSubscriberToMailerLiteMock.mockResolvedValue({ ok: false, error: 'MailerLite respondió 422' })

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(result.success).toBeUndefined()
    expect(result.error).toBeTruthy()
  })

  it('MailerLite falla de forma temporal -> error, pero el registro local ya quedó guardado (idempotente, sin duplicados)', async () => {
    syncNewsletterSubscriberToMailerLiteMock.mockResolvedValue({ ok: false, error: 'MailerLite respondió 503' })

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(result.error).toBeTruthy()
    expect(upsertConfirmedNewsletterSubscriptionMock).toHaveBeenCalledTimes(1)
  })

  it('reenviar la misma solicitud (mismo email) -> vuelve a registrar/sincronizar sin lanzar, mismo camino idempotente', async () => {
    await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))
    const second = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(second.error).toBeUndefined()
    expect(upsertConfirmedNewsletterSubscriptionMock).toHaveBeenCalledTimes(2)
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenCalledTimes(2)
  })

  it('usuario con sesión activa -> profileId viaja al registro local', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'profile-1' } } })

    await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Johan', email: 'ana@example.com' }))

    expect(upsertConfirmedNewsletterSubscriptionMock).toHaveBeenCalledWith('ana@example.com', 'Johan', 'profile-1')
  })

  describe('correo ya suscrito (status confirmed)', () => {
    it('devuelve alreadySubscribed con el mensaje específico, NUNCA el mensaje genérico de éxito', async () => {
      getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')

      const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))

      expect(result.alreadySubscribed).toBe(true)
      expect(result.message).toContain('Ya estás suscrito')
      expect(result.success).toBeUndefined()
      expect(result.error).toBeUndefined()
    })

    it('la comprobación se hace server-side contra el email normalizado', async () => {
      getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')

      await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))

      expect(getNewsletterSubscriptionStatusMock).toHaveBeenCalledWith('ana@example.com')
    })

    it('no crea ningún registro (no llama a upsertConfirmedNewsletterSubscription)', async () => {
      getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')

      await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))

      expect(upsertConfirmedNewsletterSubscriptionMock).not.toHaveBeenCalled()
    })

    it('no vuelve a disparar el correo de bienvenida (no llama a MailerLite)', async () => {
      getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')

      await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))

      expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
    })

    it('idempotente: repetir la solicitud del mismo correo confirmado nunca registra ni sincroniza nada', async () => {
      getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')

      await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))
      await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))

      expect(upsertConfirmedNewsletterSubscriptionMock).not.toHaveBeenCalled()
      expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
    })
  })

  it('correo en estado unsubscribed -> se vuelve a suscribir por el flujo normal (upsert + MailerLite), sin duplicados', async () => {
    getNewsletterSubscriptionStatusMock.mockResolvedValue('unsubscribed')

    const result = await requestNewsletterSubscriptionAction({}, makeFormData({ name: 'Ana', email: 'ana@example.com' }))

    expect(result.alreadySubscribed).toBeUndefined()
    expect(result.success).toBeTruthy()
    expect(upsertConfirmedNewsletterSubscriptionMock).toHaveBeenCalledWith('ana@example.com', 'Ana', null)
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenCalledTimes(1)
  })
})
