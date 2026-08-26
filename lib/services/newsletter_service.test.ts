import { afterEach, describe, expect, it, vi } from 'vitest'

// upsertPendingNewsletterSubscription/confirmNewsletterSubscription son el
// punto donde el nombre del formulario (ver NewsletterSubscribeForm.tsx)
// entra y sale de newsletter_subscribers — estos tests prueban el código
// REAL de newsletter_service.ts, mockeando `@/lib/supabase/admin` en el
// límite (mismo criterio que checkout_profile_sync.test.ts).
const { upsertMock, createAdminClientMock } = vi.hoisted(() => ({
  upsertMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const { upsertPendingNewsletterSubscription, confirmNewsletterSubscription } = await import('./newsletter_service')

describe('upsertPendingNewsletterSubscription', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('guarda el nombre junto con el email en el UPSERT (requisito: el nombre debe quedar disponible al confirmar)', async () => {
    upsertMock.mockResolvedValue({ error: null })
    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({ upsert: upsertMock })),
    })

    await upsertPendingNewsletterSubscription('Ana@Example.com', 'Ana Gómez', 'profile-1')

    expect(upsertMock).toHaveBeenCalledWith(
      expect.objectContaining({ email: 'ana@example.com', name: 'Ana Gómez', profile_id: 'profile-1', status: 'pending' }),
      { onConflict: 'email' }
    )
  })
})

describe('confirmNewsletterSubscription', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function mockUpdateChain(returned: { data: unknown; error: unknown }) {
    const updateChain = { eq: vi.fn(() => updateChain), select: vi.fn(() => updateChain), single: vi.fn(() => Promise.resolve(returned)) }
    createAdminClientMock.mockReturnValue({
      from: vi.fn(() => ({ update: vi.fn(() => updateChain) })),
    })
    return updateChain
  }

  it('devuelve el nombre ya guardado en la misma llamada (sin una segunda consulta) para que MailerLite lo reciba', async () => {
    mockUpdateChain({ data: { name: 'Ana Gómez' }, error: null })

    const result = await confirmNewsletterSubscription('ana@example.com')

    expect(result).toBe('Ana Gómez')
  })

  it('fila sin nombre (anterior a este campo) -> devuelve null, nunca lanza', async () => {
    mockUpdateChain({ data: { name: null }, error: null })

    const result = await confirmNewsletterSubscription('ana@example.com')

    expect(result).toBeNull()
  })
})
