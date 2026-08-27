import { afterEach, describe, expect, it, vi } from 'vitest'
import { ABANDONED_CART_STALE_AFTER_HOURS } from '@/lib/constants/abandoned_cart'

// getAdminCustomersPage / getAllAdminCustomersForExport son las puertas de
// entrada a Admin -> Clientes: llaman a la RPC admin_list_customers
// (SECURITY DEFINER, EXECUTE restringido a service_role — ver
// 20260921000000 + 20260922000000 + 20260923000000_admin_customers_
// purchased_abandoned_showall.sql) exclusivamente con createAdminClient(),
// nunca con el cliente de sesión normal. La UNION deduplicada la hace la
// RPC; este servicio traduce las 6 categorías combinables + "Mostrar Todos"
// (excluyente -> p_include_all) a los parámetros de la RPC. Estos tests
// prueban el código REAL, mockeando `@/lib/supabase/admin` en el límite.
const { rpcMock, createAdminClientMock } = vi.hoisted(() => ({
  rpcMock: vi.fn(),
  createAdminClientMock: vi.fn(),
}))

vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const { getAdminCustomersPage, getAllAdminCustomersForExport } = await import('./admin_customers_service')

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

const ALL_INCLUDE_FLAGS = [
  'p_include_all',
  'p_include_auth_newsletter',
  'p_include_authenticated',
  'p_include_newsletter',
  'p_include_admins',
  'p_include_purchased_no_account',
  'p_include_abandoned_cart',
] as const

function includeFlags() {
  const params = rpcMock.mock.calls.at(-1)?.[1] as Record<string, unknown>
  return Object.fromEntries(ALL_INCLUDE_FLAGS.map((k) => [k, params[k]]))
}

describe('getAdminCustomersPage', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('llama a la RPC admin_list_customers exclusivamente vía createAdminClient (service_role)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 1, pageSize: 20 })

    expect(createAdminClientMock).toHaveBeenCalledTimes(1)
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_limit: 20, p_offset: 0 }))
  })

  it('traduce cada categoría combinable a su booleano de la RPC (y el resto en false)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage(
      { filters: ['auth_and_newsletter', 'authenticated', 'newsletter', 'admins', 'purchased_no_account', 'abandoned_cart'] },
      { page: 1, pageSize: 20 }
    )

    expect(includeFlags()).toEqual({
      p_include_all: false,
      p_include_auth_newsletter: true,
      p_include_authenticated: true,
      p_include_newsletter: true,
      p_include_admins: true,
      p_include_purchased_no_account: true,
      p_include_abandoned_cart: true,
    })
  })

  it('"Carrito abandonado" -> p_include_abandoned_cart true + ventana desde la constante única', async () => {
    mockRpc([ROW_BETO])

    await getAdminCustomersPage({ filters: ['abandoned_cart'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_abandoned_cart: true,
      p_include_authenticated: false,
      p_abandoned_after_hours: ABANDONED_CART_STALE_AFTER_HOURS,
    }))
  })

  it('"Finalizaron compra sin cuenta" -> p_include_purchased_no_account true', async () => {
    mockRpc([ROW_BETO])

    await getAdminCustomersPage({ filters: ['purchased_no_account'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_purchased_no_account: true,
      p_include_all: false,
    }))
  })

  it('"Solo autenticados" + "Carrito abandonado" -> ambos booleanos true (UNION sin duplicados la hace la RPC)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated', 'abandoned_cart'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_authenticated: true,
      p_include_abandoned_cart: true,
    }))
  })

  it('"Mostrar Todos" -> p_include_all true y TODOS los demás booleanos false (no es "prender todo")', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['show_all'] }, { page: 1, pageSize: 20 })

    expect(includeFlags()).toEqual({
      p_include_all: true,
      p_include_auth_newsletter: false,
      p_include_authenticated: false,
      p_include_newsletter: false,
      p_include_admins: false,
      p_include_purchased_no_account: false,
      p_include_abandoned_cart: false,
    })
  })

  it('"Mostrar Todos" combinado con otra categoría -> gana show_all, la otra se ignora', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated', 'show_all', 'admins'] }, { page: 1, pageSize: 20 })

    expect(includeFlags()).toEqual({
      p_include_all: true,
      p_include_auth_newsletter: false,
      p_include_authenticated: false,
      p_include_newsletter: false,
      p_include_admins: false,
      p_include_purchased_no_account: false,
      p_include_abandoned_cart: false,
    })
  })

  it('la ventana de carrito abandonado se manda SIEMPRE desde la constante única (aunque el filtro no esté activo)', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['show_all'] }, { page: 1, pageSize: 20 })
    expect(rpcMock).toHaveBeenLastCalledWith('admin_list_customers', expect.objectContaining({
      p_abandoned_after_hours: ABANDONED_CART_STALE_AFTER_HOURS,
    }))

    await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 1, pageSize: 20 })
    expect(rpcMock).toHaveBeenLastCalledWith('admin_list_customers', expect.objectContaining({
      p_abandoned_after_hours: ABANDONED_CART_STALE_AFTER_HOURS,
    }))
  })

  it('las 6 categorías combinables juntas -> los 6 booleanos en true, p_include_all en false', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage(
      { filters: ['auth_and_newsletter', 'authenticated', 'newsletter', 'admins', 'purchased_no_account', 'abandoned_cart'] },
      { page: 1, pageSize: 20 }
    )

    expect(includeFlags()).toEqual({
      p_include_all: false,
      p_include_auth_newsletter: true,
      p_include_authenticated: true,
      p_include_newsletter: true,
      p_include_admins: true,
      p_include_purchased_no_account: true,
      p_include_abandoned_cart: true,
    })
  })

  it('búsqueda -> se manda tal cual como p_search; vacía/espacios -> null', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ search: 'juan', filters: ['authenticated'] }, { page: 1, pageSize: 20 })
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_search: 'juan' }))

    await getAdminCustomersPage({ search: '   ', filters: ['authenticated'] }, { page: 1, pageSize: 20 })
    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_search: null }))
  })

  it('paginación -> p_offset = (page-1) * pageSize', async () => {
    mockRpc([ROW_ANA])

    await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 3, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_limit: 20, p_offset: 40 }))
  })

  it('mapea id/nombre/correo/teléfono/rol/newsletter y el total desde total_count', async () => {
    mockRpc([ROW_ANA, ROW_BETO])

    const result = await getAdminCustomersPage({ filters: ['authenticated', 'newsletter'] }, { page: 1, pageSize: 20 })

    expect(result.total).toBe(2)
    expect(result.items).toEqual([
      { id: 'user-1', full_name: 'Ana Gómez', email: 'ana@example.com', phone: '3001234567', role: 'customer', newsletter_subscribed: true },
      { id: 'beto@example.com', full_name: 'Beto', email: 'beto@example.com', phone: null, role: null, newsletter_subscribed: true },
    ])
    expect(result.items[0]).not.toHaveProperty('total_count')
  })

  it('"Solo Admins" -> p_include_admins true; el rol de cada fila se propaga tal cual', async () => {
    mockRpc([ROW_ADMIN])

    const result = await getAdminCustomersPage({ filters: ['admins'] }, { page: 1, pageSize: 20 })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({ p_include_admins: true }))
    expect(result.items[0].role).toBe('admin')
  })

  it('la RPC ya devuelve filas deduplicadas -> el servicio las mapea 1:1', async () => {
    mockRpc([ROW_ADMIN])

    const result = await getAdminCustomersPage(
      { filters: ['authenticated', 'newsletter', 'admins', 'abandoned_cart'] },
      { page: 1, pageSize: 20 }
    )

    expect(result.items).toHaveLength(1)
    expect(result.items[0].id).toBe('admin-1')
  })

  it('sin resultados -> total 0, items vacío', async () => {
    mockRpc([])

    const result = await getAdminCustomersPage({ filters: ['authenticated'] }, { page: 1, pageSize: 20 })

    expect(result).toEqual({ items: [], total: 0, pendingFilters: [], noQueryRun: false })
  })

  it('error de la RPC -> lanza (nunca una página vacía silenciosa)', async () => {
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

  it('categorías duplicadas -> se colapsan antes de llamar a la RPC', async () => {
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

describe('getAllAdminCustomersForExport', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function pagedRpc(pages: unknown[][]) {
    let call = 0
    rpcMock.mockImplementation(async () => ({ data: pages[call++] ?? [], error: null }))
    createAdminClientMock.mockReturnValue({ rpc: rpcMock })
  }

  it('pagina hasta traer TODOS los clientes del filtro, no solo la primera página', async () => {
    const bigPage = Array.from({ length: 1000 }, (_, i) => ({
      id: `u-${i}`, full_name: `U${i}`, email: `u${i}@x.com`, phone: null, role: null,
      newsletter_subscribed: false, total_count: 1500,
    }))
    const rest = Array.from({ length: 500 }, (_, i) => ({
      id: `u-${1000 + i}`, full_name: `U${1000 + i}`, email: `u${1000 + i}@x.com`, phone: null, role: null,
      newsletter_subscribed: false, total_count: 1500,
    }))
    pagedRpc([bigPage, rest])

    const result = await getAllAdminCustomersForExport({ filters: ['show_all'] })

    expect(rpcMock).toHaveBeenCalledTimes(2)
    expect(rpcMock).toHaveBeenNthCalledWith(1, 'admin_list_customers', expect.objectContaining({ p_limit: 1000, p_offset: 0 }))
    expect(rpcMock).toHaveBeenNthCalledWith(2, 'admin_list_customers', expect.objectContaining({ p_limit: 1000, p_offset: 1000 }))
    expect(result.items).toHaveLength(1500)
    expect(result.total).toBe(1500)
    expect(result.truncated).toBe(false)
  })

  it('respeta filtros y búsqueda igual que la vista', async () => {
    pagedRpc([[{ id: 'a', full_name: 'A', email: 'a@x.com', phone: null, role: 'admin', newsletter_subscribed: false, total_count: 1 }]])

    await getAllAdminCustomersForExport({ filters: ['admins'], search: 'a' })

    expect(rpcMock).toHaveBeenCalledWith('admin_list_customers', expect.objectContaining({
      p_include_admins: true,
      p_include_all: false,
      p_search: 'a',
    }))
  })

  it('0 resultados -> items vacío, total 0, sin truncar', async () => {
    pagedRpc([[]])

    const result = await getAllAdminCustomersForExport({ filters: ['authenticated'] })

    expect(result).toEqual({ items: [], total: 0, truncated: false })
  })

  it('sin categorías -> no toca la base', async () => {
    mockRpc([ROW_ANA])

    const result = await getAllAdminCustomersForExport({ filters: [] })

    expect(rpcMock).not.toHaveBeenCalled()
    expect(result).toEqual({ items: [], total: 0, truncated: false })
  })
})
