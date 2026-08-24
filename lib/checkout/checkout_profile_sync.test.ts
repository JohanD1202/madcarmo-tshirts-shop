import { afterEach, describe, expect, it, vi } from 'vitest'
import type { CheckoutCustomer } from '@/types/checkout'

// syncBuyerInfoToProfile (llamada desde app/carrito/page.tsx al continuar el
// paso "Información del cliente" del checkout) es la única función que
// sincroniza los Datos Personales del comprador autenticado hacia
// `profiles`. Estos tests ejercitan el código REAL de
// checkout_profile_sync.ts, mockeando `@/lib/supabase/client` en el límite
// (mismo criterio que combos_service.test.ts sobre `@/lib/supabase/server`).
const { getUserMock, updateMock, eqMock } = vi.hoisted(() => ({
  getUserMock: vi.fn(),
  updateMock: vi.fn(),
  eqMock: vi.fn(),
}))

vi.mock('@/lib/supabase/client', () => ({
  createClient: () => ({
    auth: { getUser: getUserMock },
    from: (table: string) => ({
      update: (payload: unknown) => {
        updateMock(table, payload)
        return { eq: eqMock }
      },
    }),
  }),
}))

const { syncBuyerInfoToProfile } = await import('./checkout_profile_sync')

function makeCustomer(overrides: Partial<CheckoutCustomer> = {}): CheckoutCustomer {
  return {
    firstName: 'Ana',
    secondName: '',
    lastName: 'Gómez',
    secondLastName: '',
    email: 'ana@example.com',
    phone: '3001234567',
    documentType: 'CC',
    documentNumber: '123456789',
    ...overrides,
  }
}

describe('syncBuyerInfoToProfile', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('sin sesión (guest checkout) -> skipped, sin tocar profiles', async () => {
    getUserMock.mockResolvedValue({ data: { user: null } })

    const result = await syncBuyerInfoToProfile(makeCustomer())

    expect(result).toEqual({ status: 'skipped' })
    expect(updateMock).not.toHaveBeenCalled()
  })

  it('autenticado -> incluye el teléfono (trim) junto con el resto de Datos Personales', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    eqMock.mockResolvedValue({ error: null })

    const result = await syncBuyerInfoToProfile(makeCustomer({ phone: '  3001234567  ' }))

    expect(result).toEqual({ status: 'synced' })
    expect(updateMock).toHaveBeenCalledWith('profiles', {
      first_name: 'Ana',
      second_name: null,
      last_name: 'Gómez',
      second_last_name: null,
      document_type: 'CC',
      document_number: '123456789',
      phone: '3001234567',
    })
    expect(eqMock).toHaveBeenCalledWith('id', 'user-1')
  })

  it('teléfono vacío/solo espacios -> se guarda como null (mismo criterio que updatePersonalDataAction)', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    eqMock.mockResolvedValue({ error: null })

    await syncBuyerInfoToProfile(makeCustomer({ phone: '   ' }))

    expect(updateMock).toHaveBeenCalledWith('profiles', expect.objectContaining({ phone: null }))
  })

  it('conflicto de documento único -> document_conflict con mensaje para el usuario', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    eqMock.mockResolvedValue({
      error: { code: '23505', message: 'duplicate key value violates unique constraint "profiles_document_number_key"' },
    })

    const result = await syncBuyerInfoToProfile(makeCustomer())

    expect(result.status).toBe('document_conflict')
  })

  it('otro error de Supabase -> status error, sin bloquear el checkout', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    eqMock.mockResolvedValue({ error: { code: '500', message: 'boom' } })

    const result = await syncBuyerInfoToProfile(makeCustomer())

    expect(result).toEqual({ status: 'error' })
  })
})
