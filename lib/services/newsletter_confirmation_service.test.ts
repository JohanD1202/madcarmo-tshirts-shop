import { afterEach, describe, expect, it, vi } from 'vitest'

// El flujo de confirmación por enlace (purpose='confirm') fue ELIMINADO —
// ver cabecera de newsletter_confirmation_service.ts: la suscripción ahora
// queda 'confirmed' de inmediato en requestNewsletterSubscriptionAction, sin
// token ni correo de Resend de por medio. Este archivo solo prueba lo que
// sigue vigente: consumeNewsletterUnsubscribeToken (purpose='unsubscribe'),
// que no cambió con este requisito. Mismo criterio de mockeo que el resto
// de la suite: `@/lib/supabase/admin` en el límite (mismo criterio que
// checkout_profile_sync.test.ts).
const { maybeSingleMock, updateEqMock, createAdminClientMock, cancelNewsletterSubscriptionMock, getNewsletterSubscriptionStatusMock } = vi.hoisted(() => ({
  maybeSingleMock: vi.fn(),
  updateEqMock: vi.fn(),
  createAdminClientMock: vi.fn(),
  cancelNewsletterSubscriptionMock: vi.fn(),
  getNewsletterSubscriptionStatusMock: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: createAdminClientMock,
}))
vi.mock('@/lib/services/newsletter_service', () => ({
  cancelNewsletterSubscription: cancelNewsletterSubscriptionMock,
  getNewsletterSubscriptionStatus: getNewsletterSubscriptionStatusMock,
}))

const { consumeNewsletterUnsubscribeToken } = await import('./newsletter_confirmation_service')

const TOKEN = 'a-valid-unsubscribe-token'

function mockAdminClient() {
  // Cadena de lectura: .from().select().eq().eq().maybeSingle()
  const selectChain = { eq: vi.fn(() => selectChain), maybeSingle: maybeSingleMock }
  // Cadena de escritura: .from().update().eq()
  const updateChain = { eq: updateEqMock }

  createAdminClientMock.mockReturnValue({
    from: vi.fn(() => ({
      select: vi.fn(() => selectChain),
      update: vi.fn(() => updateChain),
    })),
  })
}

describe('consumeNewsletterUnsubscribeToken', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('token inexistente -> "invalid", nunca desuscribe', async () => {
    mockAdminClient()
    maybeSingleMock.mockResolvedValue({ data: null, error: null })

    const result = await consumeNewsletterUnsubscribeToken(TOKEN)

    expect(result).toBe('invalid')
    expect(cancelNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })

  it('token expirado -> "expired", nunca desuscribe', async () => {
    mockAdminClient()
    maybeSingleMock.mockResolvedValue({
      data: {
        id: 'token-1',
        email: 'ana@example.com',
        token_hash: 'hash',
        expires_at: new Date(Date.now() - 60_000).toISOString(),
        used_at: null,
        created_at: new Date().toISOString(),
      },
      error: null,
    })

    const result = await consumeNewsletterUnsubscribeToken(TOKEN)

    expect(result).toBe('expired')
    expect(cancelNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })

  it('token ya usado + email ya unsubscribed -> "already_unsubscribed"', async () => {
    mockAdminClient()
    maybeSingleMock.mockResolvedValue({
      data: {
        id: 'token-1',
        email: 'ana@example.com',
        token_hash: 'hash',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        used_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
      error: null,
    })
    getNewsletterSubscriptionStatusMock.mockResolvedValue('unsubscribed')

    const result = await consumeNewsletterUnsubscribeToken(TOKEN)

    expect(result).toBe('already_unsubscribed')
    expect(cancelNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })

  it('token ya usado + email vuelto a suscribir después -> "invalid" (un enlace viejo nunca pisa una decisión más reciente)', async () => {
    mockAdminClient()
    maybeSingleMock.mockResolvedValue({
      data: {
        id: 'token-1',
        email: 'ana@example.com',
        token_hash: 'hash',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        used_at: new Date().toISOString(),
        created_at: new Date().toISOString(),
      },
      error: null,
    })
    getNewsletterSubscriptionStatusMock.mockResolvedValue('confirmed')

    const result = await consumeNewsletterUnsubscribeToken(TOKEN)

    expect(result).toBe('invalid')
    expect(cancelNewsletterSubscriptionMock).not.toHaveBeenCalled()
  })

  it('clic válido -> marca el token usado y cancela la suscripción', async () => {
    mockAdminClient()
    maybeSingleMock.mockResolvedValue({
      data: {
        id: 'token-1',
        email: 'ana@example.com',
        token_hash: 'hash',
        expires_at: new Date(Date.now() + 60_000).toISOString(),
        used_at: null,
        created_at: new Date().toISOString(),
      },
      error: null,
    })
    updateEqMock.mockResolvedValue({ error: null })
    cancelNewsletterSubscriptionMock.mockResolvedValue(undefined)

    const result = await consumeNewsletterUnsubscribeToken(TOKEN)

    expect(result).toBe('unsubscribed')
    expect(cancelNewsletterSubscriptionMock).toHaveBeenCalledWith('ana@example.com')
  })
})
