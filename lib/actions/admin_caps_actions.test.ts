import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'
import type { Cap } from '@/types/database'

const {
  requireAdminMock,
  getCapMock,
  createCapMock,
  updateCapMock,
  updateCapSeoMock,
  deleteCapMock,
  addCapImageMock,
  deleteCapImageMock,
  setMainCapImageMock,
  reorderCapsSubsetMock,
  moveCapToPositionMock,
  assertCapDeletableMock,
  deleteStorageObjectByUrlMock,
  setCapVariantStockMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  getCapMock: vi.fn(),
  createCapMock: vi.fn(),
  updateCapMock: vi.fn(),
  updateCapSeoMock: vi.fn(),
  deleteCapMock: vi.fn(),
  addCapImageMock: vi.fn(),
  deleteCapImageMock: vi.fn(),
  setMainCapImageMock: vi.fn(),
  reorderCapsSubsetMock: vi.fn(),
  moveCapToPositionMock: vi.fn(),
  assertCapDeletableMock: vi.fn(),
  deleteStorageObjectByUrlMock: vi.fn(),
  setCapVariantStockMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/services/caps_service', () => ({
  getCap: getCapMock,
  createCap: createCapMock,
  updateCap: updateCapMock,
  updateCapSeo: updateCapSeoMock,
  deleteCap: deleteCapMock,
  addCapImage: addCapImageMock,
  deleteCapImage: deleteCapImageMock,
  setMainCapImage: setMainCapImageMock,
  reorderCapsSubset: reorderCapsSubsetMock,
  moveCapToPosition: moveCapToPositionMock,
  assertCapDeletable: assertCapDeletableMock,
}))
vi.mock('@/lib/storage/tshirt_images', () => ({ deleteStorageObjectByUrl: deleteStorageObjectByUrlMock }))
vi.mock('@/lib/services/stock_service', () => ({ setCapVariantStock: setCapVariantStockMock }))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

const { deleteCapAction } = await import('./admin_caps_actions')

function makeCap(overrides: Partial<Cap> = {}): Cap {
  return {
    id: 'cap-1',
    name: 'Snapback',
    slug: 'snapback',
    reference: 'MDCG-0001',
    price: 80000,
    description: '',
    created_at: '2026-08-20T10:00:00Z',
    is_visible: true,
    meta_title: null,
    meta_description: null,
    seo_auto: true,
    display_order: 1,
    gender_id: 'gender-1',
    genders: { id: 'gender-1', name: 'Hombre', slug: 'hombre', display_order: 0 },
    color: 'Negro',
    color_hex: '#000000',
    categories: [],
    tags: [],
    cap_images: [],
    cap_variants: [],
    ...overrides,
  } as Cap
}

// Bloqueo preventivo de eliminación de gorras (ver assertCapDeletable en
// caps_service.ts, que cubre tanto pertenencia a Combos como historial de
// pedidos vía la variante única 'U' de la gorra): estos tests verifican que
// deleteCapAction consulta esa guarda ANTES de intentar cualquier DELETE, y
// que el mensaje amigable que arma esa guarda (nunca un error crudo de
// Postgres) llega tal cual hasta el resultado de la Server Action.
describe('deleteCapAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la operación si el usuario no es administrador, sin consultar nada', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await deleteCapAction('cap-1')

    expect(result.error).toBe('No autorizado')
    expect(getCapMock).not.toHaveBeenCalled()
  })

  it('devuelve error si la gorra ya no existe', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getCapMock.mockResolvedValue(null)

    const result = await deleteCapAction('cap-1')

    expect(result.error).toBe('La gorra ya no existe')
    expect(assertCapDeletableMock).not.toHaveBeenCalled()
  })

  it('bloquea la eliminación con un mensaje amigable si la gorra pertenece a uno o más Combos, sin borrar nada', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getCapMock.mockResolvedValue(makeCap())
    assertCapDeletableMock.mockRejectedValue(
      new AppError(
        'No se puede eliminar esta gorra porque pertenece a este Combo: Combo Verano. Retírala de ese Combo antes de eliminarla.',
        'CAP_IN_COMBO'
      )
    )

    const result = await deleteCapAction('cap-1')

    expect(result.error).toBe(
      'No se puede eliminar esta gorra porque pertenece a este Combo: Combo Verano. Retírala de ese Combo antes de eliminarla.'
    )
    expect(deleteStorageObjectByUrlMock).not.toHaveBeenCalled()
    expect(deleteCapMock).not.toHaveBeenCalled()
  })

  it('bloquea la eliminación con un mensaje amigable si la gorra ya tiene pedidos, sin borrar nada', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getCapMock.mockResolvedValue(makeCap())
    assertCapDeletableMock.mockRejectedValue(
      new AppError(
        'No se puede eliminar esta gorra porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta gorra no puede eliminarse.',
        'CAP_HAS_ORDERS'
      )
    )

    const result = await deleteCapAction('cap-1')

    expect(result.error).toBe(
      'No se puede eliminar esta gorra porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta gorra no puede eliminarse.'
    )
    expect(deleteCapMock).not.toHaveBeenCalled()
  })

  it('elimina la gorra cuando no pertenece a ningún Combo y no tiene pedidos', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const cap = makeCap({ cap_images: [{ id: 'image-1', cap_id: 'cap-1', url: 'https://example.com/a.png', sequence: 0 }] })
    getCapMock.mockResolvedValue(cap)
    assertCapDeletableMock.mockResolvedValue(undefined)
    deleteStorageObjectByUrlMock.mockResolvedValue(undefined)
    deleteCapMock.mockResolvedValue(undefined)

    const result = await deleteCapAction('cap-1')

    expect(result).toEqual({})
    expect(assertCapDeletableMock).toHaveBeenCalledWith('cap-1')
    expect(deleteCapMock).toHaveBeenCalledWith('cap-1')
  })
})
