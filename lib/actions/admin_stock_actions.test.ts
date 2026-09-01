import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'
import type { AdminSetVariantStockResult, AdminVariantStockRow, Combo, InventoryMovement } from '@/types/database'
import type { AssociatedCombo } from '@/lib/services/combos_service'

const {
  requireAdminMock,
  setTshirtVariantStockMock,
  setCapVariantStockMock,
  getAdminVariantStockRowsForProductMock,
  getAdminVariantStockRowsForProductsMock,
  getProductInventoryMovementsMock,
  setLowStockThresholdMock,
  getComboMock,
  getCombosAssociatedWithTshirtMock,
  getCombosAssociatedWithCapMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  setTshirtVariantStockMock: vi.fn(),
  setCapVariantStockMock: vi.fn(),
  getAdminVariantStockRowsForProductMock: vi.fn(),
  getAdminVariantStockRowsForProductsMock: vi.fn(),
  getProductInventoryMovementsMock: vi.fn(),
  setLowStockThresholdMock: vi.fn(),
  getComboMock: vi.fn(),
  getCombosAssociatedWithTshirtMock: vi.fn(),
  getCombosAssociatedWithCapMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/services/stock_service', () => ({
  setTshirtVariantStock: setTshirtVariantStockMock,
  setCapVariantStock: setCapVariantStockMock,
  getAdminVariantStockRowsForProduct: getAdminVariantStockRowsForProductMock,
  getAdminVariantStockRowsForProducts: getAdminVariantStockRowsForProductsMock,
  getProductInventoryMovements: getProductInventoryMovementsMock,
  setLowStockThreshold: setLowStockThresholdMock,
}))
vi.mock('@/lib/services/combos_service', () => ({
  getCombo: getComboMock,
  getCombosAssociatedWithTshirt: getCombosAssociatedWithTshirtMock,
  getCombosAssociatedWithCap: getCombosAssociatedWithCapMock,
}))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

const {
  setTshirtVariantStockAction,
  setCapVariantStockAction,
  getAdminVariantStockRowsForProductAction,
  getProductInventoryMovementsAction,
  getAssociatedCombosAction,
  setLowStockThresholdAction,
  getComboStockDetailAction,
} = await import('./admin_stock_actions')

// Estas Server Actions son la única puerta de escritura/lectura de
// inventario alcanzable desde el navegador (ver admin_set_tshirt_variant_stock
// / stock_service.ts) — requireAdmin() es la primera capa (falla rápido,
// sin round-trip a Postgres); la RPC vuelve a validar is_admin() adentro,
// pero esa segunda capa solo se puede probar contra Postgres real (ver
// supabase/manual_verification/stock_admin_phase2.sql), no con estos mocks.
describe('setTshirtVariantStockAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la operación si el usuario no es administrador, sin llamar al servicio', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await setTshirtVariantStockAction('variant-1', 10)

    expect(result.error).toBe('No autorizado')
    expect(setTshirtVariantStockMock).not.toHaveBeenCalled()
  })

  it('rechaza una cantidad negativa antes de llamar al servicio', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const result = await setTshirtVariantStockAction('variant-1', -1)

    expect(result.error).toMatch(/mayor o igual a cero/)
    expect(setTshirtVariantStockMock).not.toHaveBeenCalled()
  })

  it('rechaza una cantidad no entera antes de llamar al servicio', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const result = await setTshirtVariantStockAction('variant-1', 3.5)

    expect(result.error).toMatch(/entero/)
    expect(setTshirtVariantStockMock).not.toHaveBeenCalled()
  })

  it('llama al servicio con la variante/cantidad/nota y revalida /admin/stock cuando la operación tiene éxito', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const rpcResult: AdminSetVariantStockResult = {
      variant_id: 'variant-1',
      on_hand: 10,
      reserved: 2,
      available: 8,
      movement_id: 'movement-1',
    }
    setTshirtVariantStockMock.mockResolvedValue(rpcResult)

    const result = await setTshirtVariantStockAction('variant-1', 10, 'Reposición de inventario')

    expect(setTshirtVariantStockMock).toHaveBeenCalledWith('variant-1', 10, 'Reposición de inventario')
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/stock')
    expect(result).toEqual({ data: rpcResult })
  })

  it('propaga el mensaje de negocio de la RPC (ej. on_hand < reserved) como error legible, sin revalidar', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    setTshirtVariantStockMock.mockRejectedValue(
      new AppError('El stock físico no puede ser menor que las unidades actualmente reservadas (reservadas: 3)')
    )

    const result = await setTshirtVariantStockAction('variant-1', 1)

    expect(result.error).toBe('El stock físico no puede ser menor que las unidades actualmente reservadas (reservadas: 3)')
    expect(revalidatePathMock).not.toHaveBeenCalled()
  })

  it('devuelve un mensaje genérico si el error no es un AppError reconocible', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    setTshirtVariantStockMock.mockRejectedValue(new Error('boom inesperado'))

    const result = await setTshirtVariantStockAction('variant-1', 5)

    expect(result.error).toBe('Ocurrió un error al actualizar el inventario')
  })
})

// Fase 4A — copia exacta de setTshirtVariantStockAction, para gorras.
describe('setCapVariantStockAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la operación si el usuario no es administrador, sin llamar al servicio', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await setCapVariantStockAction('cap-variant-1', 10)

    expect(result.error).toBe('No autorizado')
    expect(setCapVariantStockMock).not.toHaveBeenCalled()
  })

  it('rechaza una cantidad negativa antes de llamar al servicio', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const result = await setCapVariantStockAction('cap-variant-1', -1)

    expect(result.error).toMatch(/mayor o igual a cero/)
    expect(setCapVariantStockMock).not.toHaveBeenCalled()
  })

  it('llama al servicio con la variante/cantidad/nota y revalida /admin/stock cuando la operación tiene éxito', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const rpcResult: AdminSetVariantStockResult = {
      variant_id: 'cap-variant-1',
      on_hand: 6,
      reserved: 1,
      available: 5,
      movement_id: 'movement-2',
    }
    setCapVariantStockMock.mockResolvedValue(rpcResult)

    const result = await setCapVariantStockAction('cap-variant-1', 6, 'Carga inicial')

    expect(setCapVariantStockMock).toHaveBeenCalledWith('cap-variant-1', 6, 'Carga inicial')
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/stock')
    expect(result).toEqual({ data: rpcResult })
  })

  it('propaga el mensaje de negocio de la RPC (ej. on_hand < reserved) como error legible', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    setCapVariantStockMock.mockRejectedValue(
      new AppError('El stock físico no puede ser menor que las unidades actualmente reservadas (reservadas: 1)')
    )

    const result = await setCapVariantStockAction('cap-variant-1', 0)

    expect(result.error).toBe('El stock físico no puede ser menor que las unidades actualmente reservadas (reservadas: 1)')
  })
})

// Puebla la grilla de variantes del modal "Actualizar Stock" — ahora por
// PRODUCTO (todas sus variantes), no por una única variante (ver
// StockAdjustModal.tsx/StockMovementsDrawer.tsx, eliminados en la tarea
// "Stock por producto").
describe('getAdminVariantStockRowsForProductAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la consulta si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await getAdminVariantStockRowsForProductAction('tshirt', 'tshirt-1')

    expect(result.error).toBe('No autorizado')
    expect(getAdminVariantStockRowsForProductMock).not.toHaveBeenCalled()
  })

  it('devuelve las variantes de un producto para un administrador', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const rows: AdminVariantStockRow[] = [
      {
        product_type: 'tshirt',
        variant_id: 'variant-1',
        product_id: 'tshirt-1',
        product_name: 'Oversize',
        product_reference: 'MDC-0001',
        color: 'Negro',
        size: 'M',
        image_url: null,
        on_hand: 5,
        reserved: 1,
        available: 4,
        is_managed: true,
        stock_updated_at: '2026-08-20T10:00:00Z',
        is_out_of_stock: false,
        is_low_stock: false,
      },
    ]
    getAdminVariantStockRowsForProductMock.mockResolvedValue(rows)

    const result = await getAdminVariantStockRowsForProductAction('tshirt', 'tshirt-1')

    expect(getAdminVariantStockRowsForProductMock).toHaveBeenCalledWith('tshirt', 'tshirt-1')
    expect(result).toEqual({ data: rows })
  })
})

describe('getProductInventoryMovementsAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la consulta si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await getProductInventoryMovementsAction('tshirt', 'tshirt-1')

    expect(result.error).toBe('No autorizado')
    expect(getProductInventoryMovementsMock).not.toHaveBeenCalled()
  })

  it('devuelve el historial combinado de todas las variantes del producto para un administrador', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const movements: InventoryMovement[] = [
      {
        id: 'movement-1',
        variant_id: 'variant-1',
        product_type: 'tshirt',
        movement_type: 'sale',
        quantity_delta: -1,
        order_id: 'order-1',
        reservation_id: 'reservation-1',
        created_by: null,
        note: null,
        created_at: '2026-08-20T10:00:00Z',
        variant_color: 'Negro',
        variant_size: 'M',
      },
    ]
    getProductInventoryMovementsMock.mockResolvedValue(movements)

    const result = await getProductInventoryMovementsAction('tshirt', 'tshirt-1')

    expect(getProductInventoryMovementsMock).toHaveBeenCalledWith('tshirt', 'tshirt-1')
    expect(result).toEqual({ data: movements })
  })
})

// "Combos Asociados" (Admin -> Stock, ver ProductStockAdjustModal.tsx):
// sección puramente informativa que lista, para una Camiseta/Gorra, los
// Combos que la incluyen (getCombosAssociatedWithTshirt/Cap en
// combos_service.ts). A nivel de Server Action solo importa: requireAdmin
// como primera barrera, y que se invoque la función de servicio correcta
// según productType (nunca ambas, nunca ninguna) — el contenido devuelto y
// la ausencia de N+1 ya están cubiertos en combos_service.test.ts.
describe('getAssociatedCombosAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la consulta si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await getAssociatedCombosAction('tshirt', 'tshirt-1')

    expect(result.error).toBe('No autorizado')
    expect(getCombosAssociatedWithTshirtMock).not.toHaveBeenCalled()
    expect(getCombosAssociatedWithCapMock).not.toHaveBeenCalled()
  })

  it('para una Camiseta, consulta getCombosAssociatedWithTshirt (y nunca la de Gorras)', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const combos: AssociatedCombo[] = [
      {
        id: 'combo-1',
        name: 'Combo Street',
        reference: 'COMBO-MDC-0001',
        sizes: ['S', 'M'],
        composition: {
          tshirtItems: [{ id: 'cti-1', name: 'Camiseta Urban', reference: 'MDC-0008', quantity: 1, color: 'blanco' }],
          capItems: [],
        },
      },
    ]
    getCombosAssociatedWithTshirtMock.mockResolvedValue(combos)

    const result = await getAssociatedCombosAction('tshirt', 'tshirt-1')

    expect(getCombosAssociatedWithTshirtMock).toHaveBeenCalledWith('tshirt-1')
    expect(getCombosAssociatedWithCapMock).not.toHaveBeenCalled()
    expect(result).toEqual({ data: combos })
  })

  it('para una Gorra, consulta getCombosAssociatedWithCap (y nunca la de Camisetas)', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const combos: AssociatedCombo[] = [
      {
        id: 'combo-1',
        name: 'Combo Street',
        reference: 'COMBO-MDC-0001',
        sizes: [],
        composition: {
          tshirtItems: [],
          capItems: [{ id: 'cci-1', name: 'Gorra Classic', reference: 'MDCG-0003', quantity: 1, color: 'negro', color_hex: '#000000' }],
        },
      },
    ]
    getCombosAssociatedWithCapMock.mockResolvedValue(combos)

    const result = await getAssociatedCombosAction('cap', 'cap-1')

    expect(getCombosAssociatedWithCapMock).toHaveBeenCalledWith('cap-1')
    expect(getCombosAssociatedWithTshirtMock).not.toHaveBeenCalled()
    expect(result).toEqual({ data: combos })
  })

  it('un producto sin Combos asociados devuelve data: []', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getCombosAssociatedWithTshirtMock.mockResolvedValue([])

    const result = await getAssociatedCombosAction('tshirt', 'tshirt-1')

    expect(result).toEqual({ data: [] })
  })

  it('si el servicio falla, devuelve un mensaje de error amigable en vez de propagar la excepción', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getCombosAssociatedWithTshirtMock.mockRejectedValue(new Error('boom'))

    const result = await getAssociatedCombosAction('tshirt', 'tshirt-1')

    expect(result.error).toBeTruthy()
    expect(result.data).toBeUndefined()
  })
})

// Detalle editable + "Total Armables"/"Total Camisetas"/"Total Gorras" del
// modal de un Combo en Admin -> Stock (ver ComboStockModal.tsx) —
// "Armables" debe coincidir con la MISMA lógica que ya usa creación/edición
// de Combos (computeDraftComboAvailability, sin mockear: es código puro, se
// ejecuta tal cual para verificar que el resultado real coincide). Las
// variantes de cada camiseta/gorra vienen de la MISMA función que ya usa
// ProductStockAdjustModal (getAdminVariantStockRowsForProduct), nunca de un
// origen de datos paralelo.
describe('getComboStockDetailAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function makeCombo(overrides: Partial<Combo> = {}): Combo {
    return {
      id: 'combo-1',
      name: 'Combo Verano',
      slug: 'combo-verano',
      reference: 'MDCC-0001',
      price: 100000,
      description: '',
      created_at: '2026-08-20T10:00:00Z',
      is_visible: true,
      meta_title: null,
      meta_description: null,
      seo_auto: true,
      display_order: 0,
      sizes: ['S'],
      gender_id: 'gender-1',
      genders: { id: 'gender-1', name: 'Hombre', slug: 'hombre', display_order: 0 },
      categories: [],
      tags: [],
      combo_images: [],
      combo_tshirt_items: [],
      combo_cap_items: [],
      ...overrides,
    }
  }

  function makeVariantRow(overrides: Partial<AdminVariantStockRow> = {}): AdminVariantStockRow {
    return {
      product_type: 'tshirt',
      variant_id: 'variant-1',
      product_id: 'product-1',
      product_name: 'Oversize',
      product_reference: 'MDC-0001',
      color: 'Negro',
      size: 'S',
      image_url: null,
      on_hand: 6,
      reserved: 1,
      available: 5,
      is_managed: true,
      stock_updated_at: '2026-08-20T10:00:00Z',
      is_out_of_stock: false,
      is_low_stock: false,
      ...overrides,
    }
  }

  it('rechaza la consulta si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await getComboStockDetailAction('combo-1')

    expect(result.error).toBe('No autorizado')
    expect(getComboMock).not.toHaveBeenCalled()
  })

  it('devuelve error si el combo ya no existe', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getComboMock.mockResolvedValue(null)

    const result = await getComboStockDetailAction('combo-1')

    expect(result.error).toBe('El combo ya no existe')
  })

  it('reutiliza getAdminVariantStockRowsForProduct + computeDraftComboAvailability: una gorra con 1 unidad limita "Armables" a 1 aunque las camisetas alcancen para más', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getComboMock.mockResolvedValue(
      makeCombo({
        sizes: ['S'],
        combo_tshirt_items: [
          { id: 'item-1', combo_id: 'combo-1', tshirt_id: 'tshirt-1', quantity: 1, color: 'Negro', tshirt: { reference: 'MDC-0001', name: 'Oversize' } },
        ],
        combo_cap_items: [
          { id: 'item-2', combo_id: 'combo-1', cap_id: 'cap-1', quantity: 1, cap: { reference: 'MDCG-0001', name: 'Snapback', color: 'Rojo', color_hex: '#ff0000' } },
        ],
      })
    )
    const tshirtVariant = makeVariantRow({
      product_type: 'tshirt',
      variant_id: 'tshirt-variant-1',
      product_id: 'tshirt-1',
      color: 'Negro',
      size: 'S',
      on_hand: 6,
      reserved: 1,
      available: 5,
    })
    const capVariant = makeVariantRow({
      product_type: 'cap',
      variant_id: 'cap-variant-1',
      product_id: 'cap-1',
      color: 'Rojo',
      size: 'U',
      on_hand: 1,
      reserved: 0,
      available: 1,
    })
    getAdminVariantStockRowsForProductsMock.mockImplementation(async (productType: string, productIds: string[]) => {
      if (productType === 'tshirt' && productIds.includes('tshirt-1')) return [tshirtVariant]
      if (productType === 'cap' && productIds.includes('cap-1')) return [capVariant]
      return []
    })

    const result = await getComboStockDetailAction('combo-1')

    expect(getAdminVariantStockRowsForProductsMock).toHaveBeenCalledWith('tshirt', ['tshirt-1'])
    expect(getAdminVariantStockRowsForProductsMock).toHaveBeenCalledWith('cap', ['cap-1'])
    expect(result.data).toEqual({
      comboName: 'Combo Verano',
      comboReference: 'MDCC-0001',
      tshirts: [
        {
          itemId: 'item-1',
          productId: 'tshirt-1',
          name: 'Oversize',
          reference: 'MDC-0001',
          color: 'Negro',
          colorHex: '#000000',
          variants: [tshirtVariant],
        },
      ],
      caps: [
        {
          itemId: 'item-2',
          productId: 'cap-1',
          name: 'Snapback',
          reference: 'MDCG-0001',
          color: 'Rojo',
          colorHex: '#ff0000',
          variants: [capVariant],
        },
      ],
      tshirtsAvailable: 5,
      capsAvailable: 1,
      armable: { status: 'limited', count: 1 },
    })
  })

  it('excluye del detalle editable las variantes de tallas/colores que este Combo no vende', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getComboMock.mockResolvedValue(
      makeCombo({
        sizes: ['S'],
        combo_tshirt_items: [
          { id: 'item-1', combo_id: 'combo-1', tshirt_id: 'tshirt-1', quantity: 1, color: 'Negro', tshirt: { reference: 'MDC-0001', name: 'Oversize' } },
        ],
      })
    )
    const relevant = makeVariantRow({ variant_id: 'v-relevant', product_id: 'tshirt-1', color: 'Negro', size: 'S', available: 5 })
    const otherSize = makeVariantRow({ variant_id: 'v-other-size', product_id: 'tshirt-1', color: 'Negro', size: 'M', available: 9 })
    const otherColor = makeVariantRow({ variant_id: 'v-other-color', product_id: 'tshirt-1', color: 'Blanco', size: 'S', available: 3 })
    getAdminVariantStockRowsForProductsMock.mockResolvedValue([relevant, otherSize, otherColor])

    const result = await getComboStockDetailAction('combo-1')

    expect(result.data?.tshirts[0].variants).toEqual([relevant])
  })
})

// Fase 3 — umbral de "últimas unidades". Mismo doble filtro que
// setTshirtVariantStockAction: requireAdmin() acá, is_admin() de nuevo
// adentro de admin_set_low_stock_threshold (solo verificable con Postgres
// real, ver supabase/manual_verification).
describe('setLowStockThresholdAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la operación si el usuario no es administrador, sin llamar al servicio', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await setLowStockThresholdAction(5)

    expect(result.error).toBe('No autorizado')
    expect(setLowStockThresholdMock).not.toHaveBeenCalled()
  })

  it('rechaza un umbral negativo antes de llamar al servicio', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const result = await setLowStockThresholdAction(-1)

    expect(result.error).toMatch(/mayor o igual a cero/)
    expect(setLowStockThresholdMock).not.toHaveBeenCalled()
  })

  it('rechaza un umbral no entero antes de llamar al servicio', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const result = await setLowStockThresholdAction(2.5)

    expect(result.error).toMatch(/entero/)
    expect(setLowStockThresholdMock).not.toHaveBeenCalled()
  })

  it('guarda el nuevo umbral y revalida /admin/stock cuando la operación tiene éxito', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    setLowStockThresholdMock.mockResolvedValue(8)

    const result = await setLowStockThresholdAction(8)

    expect(setLowStockThresholdMock).toHaveBeenCalledWith(8)
    expect(revalidatePathMock).toHaveBeenCalledWith('/admin/stock')
    expect(result).toEqual({ data: 8 })
  })
})
