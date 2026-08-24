import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

const {
  requireAdminMock,
  getComboMock,
  createComboMock,
  updateComboMock,
  updateComboSeoMock,
  deleteComboMock,
  addComboImageMock,
  deleteComboImageMock,
  setMainComboImageMock,
  reorderCombosSubsetMock,
  moveComboToPositionMock,
  getCombosContainingTshirtMock,
  getCombosContainingCapMock,
  applyPromotionToComboMock,
  getTshirtByReferenceMock,
  getTshirtVariantColorsMock,
  getTshirtVariantInventoryMock,
  getCapVariantInventoryMock,
  getCapByReferenceMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  getComboMock: vi.fn(),
  createComboMock: vi.fn(),
  updateComboMock: vi.fn(),
  updateComboSeoMock: vi.fn(),
  deleteComboMock: vi.fn(),
  addComboImageMock: vi.fn(),
  deleteComboImageMock: vi.fn(),
  setMainComboImageMock: vi.fn(),
  reorderCombosSubsetMock: vi.fn(),
  moveComboToPositionMock: vi.fn(),
  getCombosContainingTshirtMock: vi.fn(),
  getCombosContainingCapMock: vi.fn(),
  applyPromotionToComboMock: vi.fn(),
  getTshirtByReferenceMock: vi.fn(),
  getTshirtVariantColorsMock: vi.fn(),
  getTshirtVariantInventoryMock: vi.fn(),
  getCapVariantInventoryMock: vi.fn(),
  getCapByReferenceMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/services/combos_service', () => ({
  getCombo: getComboMock,
  createCombo: createComboMock,
  updateCombo: updateComboMock,
  updateComboSeo: updateComboSeoMock,
  deleteCombo: deleteComboMock,
  addComboImage: addComboImageMock,
  deleteComboImage: deleteComboImageMock,
  setMainComboImage: setMainComboImageMock,
  reorderCombosSubset: reorderCombosSubsetMock,
  moveComboToPosition: moveComboToPositionMock,
  getCombosContainingTshirt: getCombosContainingTshirtMock,
  getCombosContainingCap: getCombosContainingCapMock,
}))
vi.mock('@/lib/services/promotions_service', () => ({ applyPromotionToCombo: applyPromotionToComboMock }))
vi.mock('@/lib/services/tshirts_service', () => ({
  getTshirtByReference: getTshirtByReferenceMock,
  getTshirtVariantColors: getTshirtVariantColorsMock,
}))
vi.mock('@/lib/services/stock_service', () => ({
  getTshirtVariantInventory: getTshirtVariantInventoryMock,
  getCapVariantInventory: getCapVariantInventoryMock,
}))
vi.mock('@/lib/services/caps_service', () => ({ getCapByReference: getCapByReferenceMock }))
vi.mock('@/lib/storage/tshirt_images', () => ({ deleteStorageObjectByUrl: vi.fn() }))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

const {
  createComboAction,
  updateComboAction,
  resolveProductReferenceAction,
  getTshirtVariantColorsAction,
  getTshirtVariantInventoryAction,
} = await import('./admin_combos_actions')

// Inventario por defecto para los tests que no ejercitan directamente la
// intersección de tallas (ver describe "Tallas del Combo — intersección de
// inventario real" más abajo): un único color/talla con stock, alcanza para
// que validateComboSizesAgainstInventory encuentre la talla usada en cada
// test ('M' en casi todos) sin tener que repetir este mock en cada `it`.
function defaultInventoryRow(color: string, size: string) {
  return { color, size, available: 5, isManaged: true }
}

// Payload mínimo común a los tests de creación: nombre/precio/género/
// colección + imágenes ya "subidas" (image_url/secondary_image_url) — lo
// único que varía entre tests es tshirt_items/cap_items/sizes (el foco de
// esta suite: la regla "cada camiseta del combo fija un único color real").
function buildCreateFormData(overrides: {
  tshirtItems?: unknown[]
  capItems?: unknown[]
  sizes?: string[]
  name?: string
}): FormData {
  const formData = new FormData()
  formData.set('name', overrides.name ?? 'Combo de prueba')
  formData.set('description', 'Descripción')
  formData.set('price', '129900')
  formData.set('gender_id', 'gender-1')
  formData.append('category_ids', 'category-1')
  formData.set('tshirt_items', JSON.stringify(overrides.tshirtItems ?? []))
  formData.set('cap_items', JSON.stringify(overrides.capItems ?? []))
  ;(overrides.sizes ?? []).forEach((size) => formData.append('sizes', size))
  formData.set('combo_id', 'combo-new-1')
  formData.set('image_url', 'https://example.com/main.webp')
  formData.set('secondary_image_url', 'https://example.com/secondary.webp')
  return formData
}

describe('createComboAction — color de camisetas incluidas', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('camiseta con color válido -> permitido, y el color llega tal cual a createCombo', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['negro', 'blanco'])
    getTshirtVariantInventoryMock.mockResolvedValue([defaultInventoryRow('negro', 'M')])
    createComboMock.mockResolvedValue({ id: 'combo-new-1', reference: 'COMBO-MDC-0001' })

    const formData = buildCreateFormData({
      tshirtItems: [{ id: 'tshirt-1', quantity: 1, color: 'negro' }],
      sizes: ['M'],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toBeUndefined()
    expect(result.success).toMatch(/COMBO-MDC-0001/)
    expect(createComboMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tshirt_items: [{ tshirt_id: 'tshirt-1', quantity: 1, color: 'negro' }],
      })
    )
  })

  it('camiseta sin color -> rechazado, sin llegar a consultar colores ni a crear el combo', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const formData = buildCreateFormData({
      tshirtItems: [{ id: 'tshirt-1', quantity: 1 }], // sin `color`
      sizes: ['M'],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toMatch(/color/i)
    expect(getTshirtVariantColorsMock).not.toHaveBeenCalled()
    expect(createComboMock).not.toHaveBeenCalled()
  })

  it('color que no pertenece a esa camiseta (payload manipulado) -> rechazado en servidor, sin crear el combo', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['negro', 'blanco'])

    const formData = buildCreateFormData({
      tshirtItems: [{ id: 'tshirt-1', quantity: 1, color: 'rosado' }],
      sizes: ['M'],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toMatch(/color/i)
    expect(createComboMock).not.toHaveBeenCalled()
  })

  it('dos camisetas del mismo combo pueden tener colores diferentes, y ambas comparten las mismas tallas del combo', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockImplementation(async (tshirtId: string) =>
      tshirtId === 'tshirt-1' ? ['negro', 'blanco'] : ['blanco', 'gris']
    )
    getTshirtVariantInventoryMock.mockImplementation(async (tshirtId: string) =>
      tshirtId === 'tshirt-1'
        ? [defaultInventoryRow('negro', 'M'), defaultInventoryRow('negro', 'L')]
        : [defaultInventoryRow('gris', 'M'), defaultInventoryRow('gris', 'L')]
    )
    createComboMock.mockResolvedValue({ id: 'combo-new-1', reference: 'COMBO-MDC-0002' })

    const formData = buildCreateFormData({
      tshirtItems: [
        { id: 'tshirt-1', quantity: 1, color: 'negro' },
        { id: 'tshirt-2', quantity: 1, color: 'gris' },
      ],
      sizes: ['M', 'L'],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toBeUndefined()
    expect(createComboMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tshirt_items: [
          { tshirt_id: 'tshirt-1', quantity: 1, color: 'negro' },
          { tshirt_id: 'tshirt-2', quantity: 1, color: 'gris' },
        ],
        // Un único conjunto de tallas para el combo completo — no una talla
        // independiente por camiseta (ver combo_sizes).
        sizes: ['M', 'L'],
      })
    )
  })

  it('combo compuesto únicamente por gorras nunca consulta colores de camiseta y se crea sin problema', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    createComboMock.mockResolvedValue({ id: 'combo-new-1', reference: 'COMBO-MDC-0003' })

    const formData = buildCreateFormData({
      capItems: [{ id: 'cap-1', quantity: 1 }],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toBeUndefined()
    expect(getTshirtVariantColorsMock).not.toHaveBeenCalled()
    expect(createComboMock).toHaveBeenCalledWith(
      expect.objectContaining({
        tshirt_items: [],
        cap_items: [{ cap_id: 'cap-1', quantity: 1 }],
        sizes: [],
      })
    )
  })
})

// Regresión: "null value in column \"name\" of relation \"combo\" violates
// not-null constraint" al crear un Combo con una camiseta Y una gorra a la
// vez (ver causa real en lib/utils/reorder.ts — persistDisplayOrder usaba
// upsert() con un payload parcial, ver reorder.test.ts). Estos tests
// cubren el contrato de createComboAction en sí: el nombre siempre llega
// completo a createCombo cuando el usuario lo proporcionó, y nunca se
// intenta crear el combo cuando falta.
describe('createComboAction — nombre del combo', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('nombre vacío -> bloqueado con mensaje amigable, sin llamar a createCombo', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const formData = buildCreateFormData({ name: '' })

    const result = await createComboAction({}, formData)

    expect(result.error).toBe('El nombre es requerido')
    expect(createComboMock).not.toHaveBeenCalled()
  })

  it('nombre con solo espacios -> bloqueado igual que vacío (trim), sin llamar a createCombo', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const formData = buildCreateFormData({ name: '   ' })

    const result = await createComboAction({}, formData)

    expect(result.error).toBe('El nombre es requerido')
    expect(createComboMock).not.toHaveBeenCalled()
  })

  it('nombre válido + camiseta + gorra a la vez -> crea correctamente, con el nombre completo llegando a createCombo (caso reportado: MDC-0040 talla S + MDCG-0009)', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['blanco'])
    getTshirtVariantInventoryMock.mockResolvedValue([defaultInventoryRow('blanco', 'S')])
    createComboMock.mockResolvedValue({ id: 'combo-new-1', reference: 'COMBO-MDC-0040' })

    const formData = buildCreateFormData({
      name: 'Combo Urban',
      tshirtItems: [{ id: 'tshirt-mdc-0040', quantity: 1, color: 'blanco' }],
      capItems: [{ id: 'cap-mdcg-0009', quantity: 1 }],
      sizes: ['S'],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toBeUndefined()
    expect(result.success).toMatch(/COMBO-MDC-0040/)
    expect(createComboMock).toHaveBeenCalledWith(
      expect.objectContaining({
        name: 'Combo Urban',
        tshirt_items: [{ tshirt_id: 'tshirt-mdc-0040', quantity: 1, color: 'blanco' }],
        cap_items: [{ cap_id: 'cap-mdcg-0009', quantity: 1 }],
        sizes: ['S'],
      })
    )
  })
})

describe('updateComboAction — color de camisetas incluidas', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  function buildUpdateFormData(overrides: { tshirtItems: unknown[]; capItems?: unknown[]; sizes: string[] }): FormData {
    const formData = new FormData()
    formData.set('id', 'combo-1')
    formData.set('items_touched', '1')
    formData.set('tshirt_items', JSON.stringify(overrides.tshirtItems))
    formData.set('cap_items', JSON.stringify(overrides.capItems ?? []))
    overrides.sizes.forEach((size) => formData.append('sizes', size))
    return formData
  }

  it('cambiar el color de una camiseta ya incluida a otro color válido -> permitido', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['negro', 'blanco'])
    getTshirtVariantInventoryMock.mockResolvedValue([defaultInventoryRow('blanco', 'M')])
    updateComboMock.mockResolvedValue({ id: 'combo-1' })

    const formData = buildUpdateFormData({
      tshirtItems: [{ id: 'tshirt-1', quantity: 1, color: 'blanco' }],
      sizes: ['M'],
    })

    const result = await updateComboAction({}, formData)

    expect(result.error).toBeUndefined()
    expect(updateComboMock).toHaveBeenCalledWith(
      'combo-1',
      expect.objectContaining({
        tshirt_items: [{ tshirt_id: 'tshirt-1', quantity: 1, color: 'blanco' }],
      })
    )
  })

  it('editar con un color inválido para esa camiseta -> rechazado, sin persistir cambios', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['negro', 'blanco'])

    const formData = buildUpdateFormData({
      tshirtItems: [{ id: 'tshirt-1', quantity: 1, color: 'verde' }],
      sizes: ['M'],
    })

    const result = await updateComboAction({}, formData)

    expect(result.error).toMatch(/color/i)
    expect(updateComboMock).not.toHaveBeenCalled()
  })

  it('editar dejando una camiseta sin color -> rechazado', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })

    const formData = buildUpdateFormData({
      tshirtItems: [{ id: 'tshirt-1', quantity: 1, color: null }],
      sizes: ['M'],
    })

    const result = await updateComboAction({}, formData)

    expect(result.error).toMatch(/color/i)
    expect(getTshirtVariantColorsMock).not.toHaveBeenCalled()
    expect(updateComboMock).not.toHaveBeenCalled()
  })
})

describe('resolveProductReferenceAction — colores por tipo de producto', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('para una camiseta, incluye los colores y el inventario reales de sus variantes', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtByReferenceMock.mockResolvedValue({ id: 'tshirt-1', name: 'Oversize', reference: 'MDC-0001' })
    getCombosContainingTshirtMock.mockResolvedValue([])
    const inventory = [defaultInventoryRow('negro', 'M'), defaultInventoryRow('blanco', 'M')]
    getTshirtVariantInventoryMock.mockResolvedValue(inventory)

    const result = await resolveProductReferenceAction('mdc-0001', 'tshirt')

    expect(result).not.toBeNull()
    expect(result!.colors).toEqual(['negro', 'blanco'])
    expect(result!.inventory).toEqual(inventory)
    expect(result!.capColor).toBeNull()
  })

  it('para una gorra, nunca consulta inventario/colores de camiseta y devuelve su color fijo junto con su inventario real', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getCapByReferenceMock.mockResolvedValue({ id: 'cap-1', name: 'Snapback', reference: 'MDCG-0001', color: 'negro' })
    getCombosContainingCapMock.mockResolvedValue([])
    const capInventory = [{ color: 'negro', size: 'U', available: 3, isManaged: true }]
    getCapVariantInventoryMock.mockResolvedValue(capInventory)

    const result = await resolveProductReferenceAction('mdcg-0001', 'cap')

    expect(result).not.toBeNull()
    expect(result!.colors).toEqual([])
    expect(result!.inventory).toEqual(capInventory)
    expect(result!.capColor).toBe('negro')
    expect(getCapVariantInventoryMock).toHaveBeenCalledWith('cap-1')
    expect(getTshirtVariantColorsMock).not.toHaveBeenCalled()
    expect(getTshirtVariantInventoryMock).not.toHaveBeenCalled()
  })
})

describe('Tallas del Combo — intersección de inventario real', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza una talla que no existe para alguna de las camisetas incluidas', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['negro'])
    getTshirtVariantInventoryMock.mockImplementation(async (tshirtId: string) =>
      tshirtId === 'tshirt-1'
        ? [defaultInventoryRow('negro', 'S'), defaultInventoryRow('negro', 'M')]
        : [defaultInventoryRow('negro', 'M')]
    )

    const formData = buildCreateFormData({
      tshirtItems: [
        { id: 'tshirt-1', quantity: 1, color: 'negro' },
        { id: 'tshirt-2', quantity: 1, color: 'negro' },
      ],
      sizes: ['S'],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toMatch(/talla/i)
    expect(createComboMock).not.toHaveBeenCalled()
  })

  it('rechaza el combo si no existe ninguna talla en común entre las camisetas incluidas', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['negro'])
    getTshirtVariantInventoryMock.mockImplementation(async (tshirtId: string) =>
      tshirtId === 'tshirt-1'
        ? [defaultInventoryRow('negro', 'S'), defaultInventoryRow('negro', 'M')]
        : [defaultInventoryRow('negro', 'L'), defaultInventoryRow('negro', 'XL')]
    )

    const formData = buildCreateFormData({
      tshirtItems: [
        { id: 'tshirt-1', quantity: 1, color: 'negro' },
        { id: 'tshirt-2', quantity: 1, color: 'negro' },
      ],
      sizes: ['M'],
    })

    const result = await createComboAction({}, formData)

    expect(result.error).toMatch(/talla en común/i)
    expect(createComboMock).not.toHaveBeenCalled()
  })
})

describe('getTshirtVariantColorsAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la consulta si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    await expect(getTshirtVariantColorsAction('tshirt-1')).rejects.toThrow('No autorizado')
    expect(getTshirtVariantColorsMock).not.toHaveBeenCalled()
  })

  it('devuelve los colores reales de la camiseta para un administrador', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    getTshirtVariantColorsMock.mockResolvedValue(['negro'])

    const colors = await getTshirtVariantColorsAction('tshirt-1')

    expect(getTshirtVariantColorsMock).toHaveBeenCalledWith('tshirt-1')
    expect(colors).toEqual(['negro'])
  })
})

describe('getTshirtVariantInventoryAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la consulta si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    await expect(getTshirtVariantInventoryAction('tshirt-1')).rejects.toThrow('No autorizado')
    expect(getTshirtVariantInventoryMock).not.toHaveBeenCalled()
  })

  it('devuelve el inventario real (talla + color + disponible) de la camiseta para un administrador', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const inventory = [defaultInventoryRow('negro', 'S'), defaultInventoryRow('negro', 'M')]
    getTshirtVariantInventoryMock.mockResolvedValue(inventory)

    const result = await getTshirtVariantInventoryAction('tshirt-1')

    expect(getTshirtVariantInventoryMock).toHaveBeenCalledWith('tshirt-1')
    expect(result).toEqual(inventory)
  })
})
