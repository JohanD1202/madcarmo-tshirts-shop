import { afterEach, describe, expect, it, vi } from 'vitest'

// requireUser/requireAdmin son la única puerta de autorización que
// reutilizan TODAS las Server Actions sensibles (admin_*_actions.ts,
// account_*_actions.ts) — esos archivos ya prueban "rechaza si no es
// administrador" mockeando requireAdmin como caja negra, pero ninguno
// prueba la implementación real. Acá se cubre esa única fuente de verdad
// directamente: sesión ausente, rol distinto de 'admin', y el camino
// feliz de cada una.
const { getUserMock, singleMock, eqMock, fromMock } = vi.hoisted(() => {
  const singleMock = vi.fn()
  const eqMock = vi.fn(() => ({ single: singleMock }))
  const selectMock = vi.fn(() => ({ eq: eqMock }))
  const fromMock = vi.fn(() => ({ select: selectMock }))
  return { getUserMock: vi.fn(), singleMock, eqMock, fromMock }
})

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    auth: { getUser: getUserMock },
    from: fromMock,
  }),
}))

const { requireUser } = await import('./require_user')
const { requireAdmin } = await import('./require_admin')

describe('requireUser', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('sin sesión -> lanza AppError 401, nunca consulta profiles', async () => {
    getUserMock.mockResolvedValue({ data: { user: null } })

    await expect(requireUser()).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 })
    expect(fromMock).not.toHaveBeenCalled()
  })

  it('con sesión -> devuelve el usuario de la sesión', async () => {
    const user = { id: 'user-1', email: 'ana@example.com' }
    getUserMock.mockResolvedValue({ data: { user } })

    await expect(requireUser()).resolves.toBe(user)
  })
})

describe('requireAdmin', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('sin sesión -> lanza AppError 401, nunca consulta profiles.role', async () => {
    getUserMock.mockResolvedValue({ data: { user: null } })

    await expect(requireAdmin()).rejects.toMatchObject({ code: 'UNAUTHENTICATED', status: 401 })
    expect(fromMock).not.toHaveBeenCalled()
  })

  it('con sesión pero profiles.role !== "admin" -> lanza AppError 403 (no autorizado)', async () => {
    getUserMock.mockResolvedValue({ data: { user: { id: 'user-1' } } })
    singleMock.mockResolvedValue({ data: { role: 'customer' } })

    await expect(requireAdmin()).rejects.toMatchObject({ code: 'FORBIDDEN', status: 403 })
  })

  it('con sesión y profiles.role === "admin" -> devuelve el usuario', async () => {
    const user = { id: 'admin-1' }
    getUserMock.mockResolvedValue({ data: { user } })
    singleMock.mockResolvedValue({ data: { role: 'admin' } })

    await expect(requireAdmin()).resolves.toBe(user)
    expect(eqMock).toHaveBeenCalledWith('id', 'admin-1')
  })
})
