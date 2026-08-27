import { afterEach, describe, expect, it, vi } from 'vitest'

// upsertConfirmedNewsletterSubscription es el punto donde el nombre del
// formulario (ver NewsletterSubscribeForm.tsx) entra a newsletter_subscribers
// y donde el email queda registrado como suscrito de inmediato (ver
// requisito "suscripción inmediata" — ya no existe un paso 'pending').
// Estos tests prueban el código REAL de newsletter_service.ts, mockeando
// `@/lib/supabase/admin` en el límite (mismo criterio que
// checkout_profile_sync.test.ts).
const { upsertMock, createAdminClientMock } = vi.hoisted(() => ({
  upsertMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const { upsertConfirmedNewsletterSubscription } = await import('./newsletter_service')

describe('upsertConfirmedNewsletterSubscription', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('guarda el email como status=confirmed de inmediato, junto con el nombre (requisito: suscripción inmediata, sin paso pending)', async () => {
    upsertMock.mockResolvedValue({ error: null })
    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({ upsert: upsertMock })),
    })

    await upsertConfirmedNewsletterSubscription('Ana@Example.com', 'Ana Gómez', 'profile-1')

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ana@example.com', name: 'Ana Gómez', profile_id: 'profile-1', status: 'confirmed' }),
      { onConflict: 'email' }
    )
    const [payload] = upsertMock.mock.calls[0]
    expect(payload.confirmed_at).toBeDefined()
  })

  it('email normalizado a minúsculas antes del UPSERT', async () => {
    upsertMock.mockResolvedValue({ error: null })
    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({ upsert: upsertMock })),
    })

    await upsertConfirmedNewsletterSubscription('Ana@EXAMPLE.com', 'Ana', null)

    expect(upsertMock).toHaveBeenCalledWith(expect.objectContaining({ email: 'ana@example.com' }), { onConflict: 'email' })
  })

  it('reintentar la misma solicitud (mismo email) -> mismo UPSERT, sin crear una segunda fila (onConflict: email)', async () => {
    upsertMock.mockResolvedValue({ error: null })
    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({ upsert: upsertMock })),
    })

    await upsertConfirmedNewsletterSubscription('ana@example.com', 'Ana', null)
    await upsertConfirmedNewsletterSubscription('ana@example.com', 'Ana', null)

    expect(upsertMock).toHaveBeenCalledTimes(2)
    expect(upsertMock.mock.calls[0][1]).toEqual({ onConflict: 'email' })
    expect(upsertMock.mock.calls[1][1]).toEqual({ onConflict: 'email' })
  })
})
