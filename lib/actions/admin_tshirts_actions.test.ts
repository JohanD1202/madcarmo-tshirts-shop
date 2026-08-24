import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'
import type { Tshirt } from '@/types/database'

const {
  requireAdminMock,
  getTshirtMock,
  createTshirtMock,
  updateTshirtMock,
  updateTshirtSeoMock,
  deleteTshirtMock,
  addTshirtImageMock,
  deleteTshirtImageMock,
  deleteTshirtImagesMock,
  setMainTshirtImageMock,
  addTshirtVariantMock,
  addTshirtVariantsMock,
  updateTshirtVariantMock,
  deleteTshirtVariantMock,
  deleteTshirtVariantsMock,
  reorderTshirtsSubsetMock,
  moveTshirtToPositionMock,
  assertTshirtDeletableMock,
  assertTshirtVariantsDeletableMock,
  deleteStorageObjectByUrlMock,
  applyPromotionToTshirtMock,
  setTshirtVariantStockMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  getTshirtMock: vi.fn(),
  createTshirtMock: vi.fn(),
  updateTshirtMock: vi.fn(),
  updateTshirtSeoMock: vi.fn(),
  deleteTshirtMock: vi.fn(),
  addTshirtImageMock: vi.fn(),
  deleteTshirtImageMock: vi.fn(),
  deleteTshirtImagesMock: vi.fn(),
  setMainTshirtImageMock: vi.fn(),
  addTshirtVariantMock: vi.fn(),
  addTshirtVariantsMock: vi.fn(),
  updateTshirtVariantMock: vi.fn(),
  deleteTshirtVariantMock: vi.fn(),
  deleteTshirtVariantsMock: vi.fn(),
  reorderTshirtsSubsetMock: vi.fn(),
  moveTshirtToPositionMock: vi.fn(),
  assertTshirtDeletableMock: vi.fn(),
  assertTshirtVariantsDeletableMock: vi.fn(),
  deleteStorageObjectByUrlMock: vi.fn(),
  applyPromotionToTshirtMock: vi.fn(),
  setTshirtVariantStockMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/services/tshirts_service', () => ({
  getTshirt: getTshirtMock,
  createTshirt: createTshirtMock,
  updateTshirt: updateTshirtMock,
  updateTshirtSeo: updateTshirtSeoMock,
  deleteTshirt: deleteTshirtMock,
  addTshirtImage: addTshirtImageMock,
  deleteTshirtImage: deleteTshirtImageMock,
  deleteTshirtImages: deleteTshirtImagesMock,
  setMainTshirtImage: setMainTshirtImageMock,
  addTshirtVariant: addTshirtVariantMock,
  addTshirtVariants: addTshirtVariantsMock,
  updateTshirtVariant: updateTshirtVariantMock,
  deleteTshirtVariant: deleteTshirtVariantMock,
  deleteTshirtVariants: deleteTshirtVariantsMock,
  reorderTshirtsSubset: reorderTshirtsSubsetMock,
  moveTshirtToPosition: moveTshirtToPositionMock,
  assertTshirtDeletable: assertTshirtDeletableMock,
  assertTshirtVariantsDeletable: assertTshirtVariantsDeletableMock,
}))
vi.mock('@/lib/storage/tshirt_images', () => ({ deleteStorageObjectByUrl: deleteStorageObjectByUrlMock }))
vi.mock('@/lib/services/promotions_service', () => ({ applyPromotionToTshirt: applyPromotionToTshirtMock }))
vi.mock('@/lib/services/stock_service', () => ({ setTshirtVariantStock: setTshirtVariantStockMock }))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

const { deleteTshirtAction, deleteVariantAction, checkTshirtVariantsDeletableAction } = await import('./admin_tshirts_actions')

function makeTshirt(overrides: Partial<Tshirt> = {}): Tshirt {
  return {
    id: 'tshirt-1',
    name: 'Oversize',
    slug: 'oversize',
    reference: 'MDC-0001',
    description: '',
    price: 100000,
    created_at: '2026-08-20T10:00:00Z',
    is_visible: true,
    meta_title: null,
    meta_description: null,
    seo_auto: true,
    display_order: 1,
    categories: [],
    genders: [],
    tags: [],
    image: [],
    tshirt_variants: [],
    ...overrides,
  } as Tshirt
}

// Bloqueo preventivo de eliminación de camisetas/variantes (ver
// assertTshirtDeletable/assertTshirtVariantsDeletable en tshirts_service.ts):
// estos tests verifican que deleteTshirtAction/deleteVariantAction/
// checkTshirtVariantsDeletableAction consultan esas guardas ANTES de
// intentar cualquier DELETE, y que el mensaje amigable que arman esas
// guardas (nunca un error crudo de Postgres) llega tal cual hasta el
// resultado de la Server Action.
describe('deleteTshirtAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la operación si el usuario no es administrador, sin consultar nada', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await deleteTshirtAction('tshirt-1')

    expect(result.error).toBe('No autorizado')
    expect(getTshirtMock).not.toHaveBeenCalled()
  })

  it('devuelve error si la camiseta ya no existe', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtMock.mockResolvedValue(null)

    const result = await deleteTshirtAction('tshirt-1')

    expect(result.error).toBe('La camiseta ya no existe')
    expect(assertTshirtDeletableMock).not.toHaveBeenCalled()
  })

  it('bloquea la eliminación con un mensaje amigable si la camiseta pertenece a uno o más Combos, sin borrar nada', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtMock.mockResolvedValue(makeTshirt())
    assertTshirtDeletableMock.mockRejectedValue(
      new AppError(
        'No se puede eliminar esta camiseta porque pertenece a este Combo: Combo Verano. Retírala de ese Combo antes de eliminarla.',
        'TSHIRT_IN_COMBO'
      )
    )

    const result = await deleteTshirtAction('tshirt-1')

    expect(result.error).toBe(
      'No se puede eliminar esta camiseta porque pertenece a este Combo: Combo Verano. Retírala de ese Combo antes de eliminarla.'
    )
    expect(deleteTshirtVariantsMock).not.toHaveBeenCalled()
    expect(deleteTshirtImagesMock).not.toHaveBeenCalled()
    expect(deleteTshirtMock).not.toHaveBeenCalled()
  })

  it('bloquea la eliminación con un mensaje amigable si alguna variante ya tiene pedidos, sin borrar imágenes ni la camiseta', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtMock.mockResolvedValue(
      makeTshirt({
        tshirt_variants: [{ id: 'variant-1', tshirt_id: 'tshirt-1', color: 'Negro', size: 'M', available: true }],
      })
    )
    assertTshirtDeletableMock.mockResolvedValue(undefined)
    deleteTshirtVariantsMock.mockRejectedValue(
      new AppError(
        'No se puede eliminar el color/talla "Negro / M" porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta variante no puede eliminarse.',
        'VARIANT_HAS_ORDERS'
      )
    )

    const result = await deleteTshirtAction('tshirt-1')

    expect(result.error).toBe(
      'No se puede eliminar el color/talla "Negro / M" porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta variante no puede eliminarse.'
    )
    expect(deleteTshirtImagesMock).not.toHaveBeenCalled()
    expect(deleteTshirtMock).not.toHaveBeenCalled()
  })

  it('elimina la camiseta cuando no pertenece a ningún Combo y ninguna variante tiene pedidos', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const tshirt = makeTshirt({
      tshirt_variants: [{ id: 'variant-1', tshirt_id: 'tshirt-1', color: 'Negro', size: 'M', available: true }],
      image: [{ id: 'image-1', tshirt_id: 'tshirt-1', url: 'https://example.com/a.png', sequence: 0 }],
    })
    getTshirtMock.mockResolvedValue(tshirt)
    assertTshirtDeletableMock.mockResolvedValue(undefined)
    deleteTshirtVariantsMock.mockResolvedValue(undefined)
    deleteTshirtImagesMock.mockResolvedValue(undefined)
    deleteStorageObjectByUrlMock.mockResolvedValue(undefined)
    deleteTshirtMock.mockResolvedValue(undefined)

    const result = await deleteTshirtAction('tshirt-1')

    expect(result).toEqual({})
    expect(deleteTshirtVariantsMock).toHaveBeenCalledWith(['variant-1'])
    expect(deleteTshirtMock).toHaveBeenCalledWith('tshirt-1')
  })
})

describe('deleteVariantAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('elimina la variante cuando no tiene pedidos asociados', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    deleteTshirtVariantMock.mockResolvedValue(undefined)

    const result = await deleteVariantAction('variant-1', 'tshirt-1')

    expect(result).toEqual({})
    expect(deleteTshirtVariantMock).toHaveBeenCalledWith('variant-1')
  })

  it('bloquea la eliminación con el mensaje amigable de la guarda cuando la variante ya tiene pedidos', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    deleteTshirtVariantMock.mockRejectedValue(
      new AppError(
        'No se puede eliminar el color/talla "Negro / M" porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta variante no puede eliminarse.',
        'VARIANT_HAS_ORDERS'
      )
    )

    const result = await deleteVariantAction('variant-1', 'tshirt-1')

    expect(result.error).toBe(
      'No se puede eliminar el color/talla "Negro / M" porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta variante no puede eliminarse.'
    )
  })
})

// Pre-chequeo del submit de TshirtForm.tsx (ver checkTshirtVariantsDeletableAction
// en admin_tshirts_actions.ts): debe reflejar exactamente el resultado de
// assertTshirtVariantsDeletable, sin nunca dejar pasar un error crudo.
describe('checkTshirtVariantsDeletableAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la operación si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await checkTshirtVariantsDeletableAction(['variant-1'])

    expect(result.error).toBe('No autorizado')
    expect(assertTshirtVariantsDeletableMock).not.toHaveBeenCalled()
  })

  it('no consulta nada si no hay variantes a verificar', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const result = await checkTshirtVariantsDeletableAction([])

    expect(result).toEqual({})
    expect(assertTshirtVariantsDeletableMock).not.toHaveBeenCalled()
  })

  it('devuelve sin error cuando ninguna variante está protegida', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    assertTshirtVariantsDeletableMock.mockResolvedValue(undefined)

    const result = await checkTshirtVariantsDeletableAction(['variant-1', 'variant-2'])

    expect(result).toEqual({})
    expect(assertTshirtVariantsDeletableMock).toHaveBeenCalledWith(['variant-1', 'variant-2'])
  })

  it('devuelve el mensaje amigable de la guarda cuando alguna variante está protegida', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    assertTshirtVariantsDeletableMock.mockRejectedValue(
      new AppError(
        'No se puede eliminar el color/talla "Negro / M" porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta variante no puede eliminarse.',
        'VARIANT_HAS_ORDERS'
      )
    )

    const result = await checkTshirtVariantsDeletableAction(['variant-1'])

    expect(result.error).toBe(
      'No se puede eliminar el color/talla "Negro / M" porque ya forma parte de uno o más pedidos. Para conservar el historial de ventas, esta variante no puede eliminarse.'
    )
  })
})
