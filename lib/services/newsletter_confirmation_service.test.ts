import { afterEach, describe, expect, it, vi } from 'vitest'

// consumeNewsletterConfirmationToken es el único lugar que dispara la
// sincronización con MailerLite (ver lib/newsletter/mailerlite_client.ts):
// recién cuando el clic sobre el enlace del correo confirma de verdad que
// el email es del propio suscriptor, nunca al pedir el enlace (evita
// registrar/disparar la bienvenida de MailerLite para un correo que nadie
// verificó todavía). Estos tests ejercitan el código REAL de
// newsletter_confirmation_service.ts, mockeando `@/lib/supabase/admin` en
// el límite (mismo criterio que checkout_profile_sync.test.ts).
const { maybeSingleMock, updateEqMock, createAdminClientMock, confirmNewsletterSubscriptionMock, getNewsletterSubscriptionStatusMock, syncNewsletterSubscriberToMailerLiteMock } =
  vi.hoisted(() => ({
    maybeSingleMock: vi.fn(),
    updateEqMock: vi.fn(),
    createAdminClientMock: vi.fn(),
    confirmNewsletterSubscriptionMock: vi.fn(),
    getNewsletterSubscriptionStatusMock: vi.fn(),
    syncNewsletterSubscriberToMailerLiteMock: vi.fn(),
  }))

vi.mock('@/lib/supabase/admin', () => ({
  createAdminClient: createAdminClientMock,
}))
vi.mock('@/lib/services/newsletter_service', () => ({
  confirmNewsletterSubscription: confirmNewsletterSubscriptionMock,
  cancelNewsletterSubscription: vi.fn(),
  getNewsletterSubscriptionStatus: getNewsletterSubscriptionStatusMock,
}))
vi.mock('@/lib/newsletter/mailerlite_client', () => ({
  syncNewsletterSubscriberToMailerLite: syncNewsletterSubscriberToMailerLiteMock,
}))

const { consumeNewsletterConfirmationToken } = await import('./newsletter_confirmation_service')

const TOKEN = 'a-valid-token'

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

describe('consumeNewsletterConfirmationToken', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('token inexistente -> "invalid", nunca sincroniza con MailerLite', async () => {
    mockAdminClient()
    maybeSingleMock.mockResolvedValue({ data: null, error: null })

    const result = await consumeNewsletterConfirmationToken(TOKEN)

    expect(result).toBe('invalid')
    expect(confirmNewsletterSubscriptionMock).not.toHaveBeenCalled()
    expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
  })

  it('token expirado -> "expired", nunca confirma ni sincroniza con MailerLite', async () => {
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

    const result = await consumeNewsletterConfirmationToken(TOKEN)

    expect(result).toBe('expired')
    expect(confirmNewsletterSubscriptionMock).not.toHaveBeenCalled()
    expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
  })

  it('token ya usado + suscripción ya confirmada -> "already_confirmed", nunca vuelve a sincronizar con MailerLite', async () => {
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

    const result = await consumeNewsletterConfirmationToken(TOKEN)

    expect(result).toBe('already_confirmed')
    expect(syncNewsletterSubscriberToMailerLiteMock).not.toHaveBeenCalled()
  })

  it('clic válido -> confirma la suscripción Y sincroniza email+nombre con MailerLite, en ese orden', async () => {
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
    confirmNewsletterSubscriptionMock.mockResolvedValue('Ana')
    syncNewsletterSubscriberToMailerLiteMock.mockResolvedValue({ ok: true })

    const result = await consumeNewsletterConfirmationToken(TOKEN)

    expect(result).toBe('confirmed')
    expect(confirmNewsletterSubscriptionMock).toHaveBeenCalledWith('ana@example.com')
    // El nombre que llega a MailerLite es el que devolvió
    // confirmNewsletterSubscription (ya guardado en newsletter_subscribers
    // al pedir el enlace) — nunca se vuelve a pedir aparte, y la
    // sincronización ocurre DESPUÉS de confirmar (orden de llamadas).
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenCalledWith('ana@example.com', 'Ana')
    expect(confirmNewsletterSubscriptionMock.mock.invocationCallOrder[0]).toBeLessThan(
      syncNewsletterSubscriberToMailerLiteMock.mock.invocationCallOrder[0]
    )
  })

  it('suscriptor sin nombre guardado (fila anterior a este campo) -> igual sincroniza, con nombre null', async () => {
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
    confirmNewsletterSubscriptionMock.mockResolvedValue(null)
    syncNewsletterSubscriberToMailerLiteMock.mockResolvedValue({ ok: true })

    const result = await consumeNewsletterConfirmationToken(TOKEN)

    expect(result).toBe('confirmed')
    expect(syncNewsletterSubscriberToMailerLiteMock).toHaveBeenCalledWith('ana@example.com', null)
  })

  it('MailerLite falla -> la confirmación en Madcarmo NO se ve afectada (best-effort)', async () => {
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
    confirmNewsletterSubscriptionMock.mockResolvedValue('Ana')
    syncNewsletterSubscriberToMailerLiteMock.mockResolvedValue({ ok: false, error: 'MailerLite respondió 500' })

    const result = await consumeNewsletterConfirmationToken(TOKEN)

    expect(result).toBe('confirmed')
    expect(confirmNewsletterSubscriptionMock).toHaveBeenCalledWith('ana@example.com')
  })
})
