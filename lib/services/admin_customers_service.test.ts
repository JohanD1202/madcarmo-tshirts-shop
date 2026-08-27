import { afterEach, describe, expect, it, vi } from 'vitest'

// getAdminCustomersPage es la única puerta de entrada a Admin -> Clientes:
// llama a la RPC admin_list_customers (SECURITY DEFINER, EXECUTE
// restringido a service_role — ver 20260921000000 + 20260922000000_
// admin_customers_role_management.sql) exclusivamente con createAdminClient(),
// nunca con el cliente de sesión normal. El listado es la UNION deduplicada
// (server-side, en la RPC) de las categorías elegidas por checkbox; este
// servicio solo traduce las 4 categorías implementadas (auth_and_newsletter,
// authenticated, newsletter, admins) a los booleanos de la RPC y trata las 2
// pendientes (purchased_no_account / abandoned_cart) sin tocar la base.
// Estos tests prueban el código REAL de admin_customers_service.ts,
// mockeando `@/lib/supabase/admin` en el límite.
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
  role: 'customer',
  newsletter_subscribed: true,
  total_count: 2,
}

const ROW_BETO = {
  id: 'beto@example.com',
  full_name: 'Beto',
  email: 'beto@example.com',
  phone: null,
  role: null,
  newsletter_subscribed: true,
  total_count: 2,
}

const ROW_ADMIN = {
  id: 'admin-1',
  full_name: 'Admin Uno',
  email: 'admin@example.com',
  phone: '3009999999',
  role: 'admin',
  newsletter_subscribed: false,
  total_count: 1,
}

describe('getAdminCustomersPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('llama a la RPC admin_list_customers exclusivamente vía createAdminClient (service_role, nunca el cliente de sesión)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 1, pageSize: 20 })

    expect(createAdminClientMock).toHaveBeenCalledTimes(1)
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_limit: 20, p_offset: 0 }))
  })

  it('traduce cada categoría implementada a su booleano de la RPC', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage(
      { filters: ['auth_and_newsletter', 'authenticated', 'newsletter'] },
      { page: 1, pageSize: 20 }
    )

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_auth_newsletter: true,
      p_include_authenticated: true,
      p_include_newsletter: true,
    }))
  })

  it('categoría no seleccionada -> su booleano va en false (nunca undefined)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['newsletter'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_auth_newsletter: false,
      p_include_authenticated: false,
      p_include_newsletter: true,
    }))
  })

  it('búsqueda -> se manda tal cual como p_search (la RPC decide el ILIKE contra nombre y correo)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ search: 'juan', filters: ['authenticated'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_search: 'juan' }))
  })

  it('búsqueda vacía/solo espacios -> p_search null, nunca una cadena vacía', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ search: '   ', filters: ['authenticated'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_search: null }))
  })

  it('paginación -> p_offset = (page-1) * pageSize', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 3, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_limit: 20, p_offset: 40 }))
  })

  it('mapea id/nombre/correo/teléfono/rol/newsletter y el total desde total_count (sin filtrar client-side)', async () => {
    mockRpc([ROW_ANA, ROW_BETO])

    const result = await getAdminCustomersPage({ filters: ['authenticated', 'newsletter'] }, { page: 1, pageSize: 20 })

    expect(result.total).toBe(2)
    expect(result.items).toEqual([
      { id: 'user-1', full_name: 'Ana Gómez', email: 'ana@example.com', phone: '3001234567', role: 'customer', newsletter_subscribed: true },
      { id: 'beto@example.com', full_name: 'Beto', email: 'beto@example.com', phone: null, role: null, newsletter_subscribed: true },
    ])
    expect(result.items[0]).not.toHaveProperty('total_count')
  })

  it('filtro "Solo Admins" -> p_include_admins true; el resto de booleanos en false si no se marcaron', async () => {
    mockRpc([ROW_ADMIN])

    await getAdminCustomersPage({ filters: ['admins'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_admins: true,
      p_include_auth_newsletter: false,
      p_include_authenticated: false,
      p_include_newsletter: false,
    }))
  })

  it('sin "Solo Admins" -> p_include_admins false por defecto (nunca undefined)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_include_admins: false }))
  })

  it('"Solo autenticados" + "Solo Admins" -> ambos booleanos en true (la RPC deduplica server-side)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated', 'admins'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_authenticated: true,
      p_include_admins: true,
    }))
  })

  it('"Solo Admins" -> el rol de cada fila se propaga tal cual desde la RPC', async () => {
    mockRpc([ROW_ADMIN])

    const result = await getAdminCustomersPage({ filters: ['admins'] }, { page: 1, pageSize: 20 })

    expect(result.items).toEqual([
      { id: 'admin-1', full_name: 'Admin Uno', email: 'admin@example.com', phone: '3009999999', role: 'admin', newsletter_subscribed: false },
    ])
  })

  it('la RPC ya devolvió filas deduplicadas -> el servicio las mapea 1:1, sin duplicar un admin suscrito', async () => {
    // La RPC hace UNION + DISTINCT ON: un admin que también está suscrito
    // al Newsletter llega UNA sola vez aunque encaje en varias categorías.
    mockRpc([ROW_ADMIN])

    const result = await getAdminCustomersPage({ filters: ['authenticated', 'newsletter', 'admins'] }, { page: 1, pageSize: 20 })

    expect(result.items).toHaveLength(1)
    expect(result.items[0].id).toBe('admin-1')
  })

  it('suscriptor sin cuenta -> phone queda null, nunca un valor inventado', async () => {
    mockRpc([ROW_BETO])

    const result = await getAdminCustomersPage({ filters: ['newsletter'] }, { page: 1, pageSize: 20 })

    expect(result.items[0].phone).toBeNull()
  })

  it('sin resultados -> total 0, items vacío (no explota al leer total_count de una fila inexistente)', async () => {
    mockRpc([])

    const result = await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 1, pageSize: 20 })

    expect(result).toEqual({ items: [], total: 0, pendingFilters: [], noQueryRun: false })
  })

  it('error de la RPC -> lanza (nunca devuelve una página vacía silenciosa ante un fallo real)', async () => {
    rpcMock.mockResolvedValue({ data: null, error: { message: 'algo falló', code: 'XX000' } })
    createAdminClientMock.mockReturnValue({ rpc: rpcMock })

    await expect(getAdminCustomersPage({ filters: ['authenticated'] }, { page: 1, pageSize: 20 })).rejects.toThrow()
  })

  it('sin ninguna categoría seleccionada -> no toca la base y devuelve noQueryRun', async () => {
    mockRpc([ROW_ANA])

    const result = await getAdminCustomersPage({ filters: [] }, { page: 1, pageSize: 20 })

    expect(rpcMock).not.toHaveBeenCalled()
    expect(result).toEqual({ items: [], total: 0, pendingFilters: [], noQueryRun: true })
  })

  it('solo categorías pendientes (Carrito abandonado / Finalizaron compra) -> no ejecuta consulta, las reporta como pendientes', async () => {
    mockRpc([ROW_ANA])

    const result = await getAdminCustomersPage(
      { filters: ['abandoned_cart', 'purchased_no_account'] },
      { page: 1, pageSize: 20 }
    )

    expect(rpcMock).not.toHaveBeenCalled()
    expect(result.noQueryRun).toBe(true)
    expect(result.pendingFilters).toEqual(expect.arrayContaining(['purchased_no_account', 'abandoned_cart']))
    expect(result.pendingFilters).toHaveLength(2)
  })

  it('mezcla implementada + pendiente -> ejecuta solo la lógica implementada y reporta la pendiente', async () => {
    mockRpc([ROW_ANA])

    const result = await getAdminCustomersPage(
      { filters: ['authenticated', 'abandoned_cart'] },
      { page: 1, pageSize: 20 }
    )

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_authenticated: true,
      p_include_auth_newsletter: false,
      p_include_newsletter: false,
    }))
    expect(result.noQueryRun).toBe(false)
    expect(result.pendingFilters).toEqual(['abandoned_cart'])
    expect(result.items).toHaveLength(1)
  })

  it('categorías duplicadas -> se deduplican antes de llamar a la RPC', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage(
      { filters: ['authenticated', 'authenticated', 'newsletter'] },
      { page: 1, pageSize: 20 }
    )

    expect(rpcMock).toHaveBeenCalledTimes(1)
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_authenticated: true,
      p_include_newsletter: true,
    }))
  })
})
