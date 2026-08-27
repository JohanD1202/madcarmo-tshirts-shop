import { afterEach, describe, expect, it, vi } from 'vitest'

// getAdminCustomersPage es la única puerta de entrada a Admin -> Clientes:
// llama a la RPC admin_list_customers (SECURITY DEFINER, EXECUTE
// restringido a service_role — ver 20260920000000_admin_list_customers.sql)
// exclusivamente con createAdminClient(), nunca con el cliente de sesión
// normal — un usuario normal no tiene forma de alcanzar esta función ni
// aunque conociera su nombre, porque REVOKE ALL ... FROM PUBLIC le niega
// el EXECUTE. Estos tests prueban el código REAL de
// admin_customers_service.ts, mockeando `@/lib/supabase/admin` en el
// límite (mismo criterio que checkout_profile_sync.test.ts).
const { rpcMock, createAdminClientMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const { getAdminCustomersPage } = await import('./admin_customers_service')

function mockRpc(rows: unknown[]) {
  rpcMock.mockResolvedValue({ data: rows, error: null })
  createAdminClientMock.mockReturnValue({ rpc: rpcMock })
}

const ROW_ANA = {
  id: 'user-1',
  full_name: 'Ana Gómez',
  email: 'ana@example.com',
  phone: '3001234567',
  newsletter_subscribed: true,
  total_count: 2,
}

const ROW_BETO = {
  id: 'user-2',
  full_name: null,
  email: 'beto@example.com',
  phone: null,
  newsletter_subscribed: false,
  total_count: 2,
}

describe('getAdminCustomersPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('llama a la RPC admin_list_customers exclusivamente vía createAdminClient (service_role, nunca el cliente de sesión)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({}, { page: 1, pageSize: 20 })

    expect(createAdminClientMock).toHaveBeenCalledTimes(1)
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_limit: 20, p_offset: 0 }))
  })

  it('búsqueda por nombre o correo -> se manda tal cual como p_search (la RPC decide el ILIKE contra ambas columnas)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ search: 'Ana' }, { page: 1, pageSize: 20 })
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_search: 'Ana' }))

    await getAdminCustomersPage({ search: 'ana@example.com' }, { page: 1, pageSize: 20 })
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_search: 'ana@example.com' }))
  })

  it('búsqueda vacía/solo espacios -> p_search null, nunca una cadena vacía', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ search: '   ' }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_search: null }))
  })

  it('filtro "Suscritos al Newsletter" -> p_newsletter_only true', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ newsletterOnly: true }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_newsletter_only: true }))
  })

  it('sin filtro Newsletter -> p_newsletter_only false por defecto (nunca undefined)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({}, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_newsletter_only: false }))
  })

  it('paginación -> p_offset = (page-1) * pageSize', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({}, { page: 3, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_limit: 20, p_offset: 40 }))
  })

  it('mapea correctamente name/email/phone/newsletter_subscribed y el total desde total_count (sin filtrar client-side)', async () => {
    mockRpc([ROW_ANA, ROW_BETO])

    const result = await getAdminCustomersPage({}, { page: 1, pageSize: 20 })

    expect(result.total).toBe(2)
    expect(result.items).toEqual([
      { id: 'user-1', full_name: 'Ana Gómez', email: 'ana@example.com', phone: '3001234567', newsletter_subscribed: true },
      { id: 'user-2', full_name: null, email: 'beto@example.com', phone: null, newsletter_subscribed: false },
    ])
    // total_count nunca se filtra hacia AdminCustomerListItem
    expect(result.items[0]).not.toHaveProperty('total_count')
  })

  it('cliente sin teléfono -> phone queda null, nunca un valor inventado', async () => {
    mockRpc([ROW_BETO])

    const result = await getAdminCustomersPage({}, { page: 1, pageSize: 20 })

    expect(result.items[0].phone).toBeNull()
  })

  it('cliente sin suscripción al Newsletter -> newsletter_subscribed en false', async () => {
    mockRpc([ROW_BETO])

    const result = await getAdminCustomersPage({}, { page: 1, pageSize: 20 })

    expect(result.items[0].newsletter_subscribed).toBe(false)
  })

  it('sin resultados -> total 0, items vacío (no explota al leer total_count de una fila inexistente)', async () => {
    mockRpc([])

    const result = await getAdminCustomersPage({}, { page: 1, pageSize: 20 })

    expect(result).toEqual({ items: [], total: 0 })
  })

  it('error de la RPC -> lanza (nunca devuelve una página vacía silenciosa ante un fallo real)', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: 'algo falló', code: 'XX000' } })
    createAdminClientMock.mockReturnValue({ rpc: rpcMock })

    await expect(getAdminCustomersPage({}, { page: 1, pageSize: 20 })).rejects.toThrow()
  })
})
