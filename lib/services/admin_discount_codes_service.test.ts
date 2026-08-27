import { afterEach, describe, expect, it, vi } from 'vitest'

// admin_discount_codes_service.ts administra el catálogo public.discount_codes
// (RLS deny-all) exclusivamente con createAdminClient() (service_role). Estos
// tests prueban el código REAL, mockeando `@/lib/supabase/admin` en el
// límite — mismo criterio que newsletter_service.test.ts /
// admin_customers_service.test.ts.
const { createAdminClientMock } = vi.hoisted(() => ({ createAdminClientMock: vi.fn() }))
vi.mock('@/lib/supabase/admin', () => ({ createAdminClient: createAdminClientMock }))

const {
  listDiscountCodes,
  createDiscountCode,
  updateDiscountCode,
  setDiscountCodeActive,
  deleteDiscountCode,
} = await import('./admin_discount_codes_service')

const ROW = {
  id: 'code-1',
  code: 'MADCARMO10',
  discount_type: 'percentage',
  discount_value: 10,
  active: true,
  starts_at: null,
  ends_at: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

afterEach(() => vi.clearAllMocks())

describe('listDiscountCodes', () => {
  it('devuelve todos los cupones (activos e inactivos) y marca has_redemptions por cupón', async () => {
    const inactive = { ...ROW, id: 'code-2', code: 'VERANO20', discount_value: 20, active: false }
    const orderMock = vi.fn().mockResolvedValue({ data: [ROW, inactive], error: null })
    const codesSelect = vi.fn(() => ({ order: orderMock }))
    const redemptionsSelect = vi.fn().mockResolvedValue({ data: [{ discount_code_id: 'code-1' }], error: null })

    createAdminClientMock.mockReturnValue({
      from: vi.fn((table: string) =>
        table === 'discount_codes' ? { select: codesSelect } : { select: redemptionsSelect }
      ),
    })

    const result = await listDiscountCodes()

    expect(result).toHaveLength(2)
    expect(result[0]).toMatchObject({ code: 'MADCARMO10', active: true, has_redemptions: true })
    expect(result[1]).toMatchObject({ code: 'VERANO20', active: false, has_redemptions: false })
  })

  it('error de la consulta -> lanza (nunca una lista vacía silenciosa)', async () => {
    const orderMock = vi.fn().mockResolvedValue({ data: null, error: { code: 'XX000', message: 'boom' } })
    createAdminClientMock.mockReturnValue({ from: vi.fn(() => ({ select: vi.fn(() => ({ order: orderMock })) })) })

    await expect(listDiscountCodes()).rejects.toThrow()
  })
})

describe('createDiscountCode', () => {
  function mockInsert(result: { data: unknown; error: unknown }) {
    const single = vi.fn().mockResolvedValue(result)
    const select = vi.fn(() => ({ single }))
    const insert = vi.fn(() => ({ select }))
    createAdminClientMock.mockReturnValue({ from: vi.fn(() => ({ insert })) })
    return insert
  }

  it('recorta espacios en los bordes y persiste el código en MAYÚSCULAS + active=true + discount_type percentage', async () => {
    const insert = mockInsert({ data: { ...ROW, code: 'VERANO20', discount_value: 20 }, error: null })

    await createDiscountCode({ code: '  VERANO20  ', discountPercentage: 20 })

    expect(insert).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'VERANO20', discount_type: 'percentage', discount_value: 20, active: true })
    )
  })

  it('rechaza un código en minúsculas (madcarmo10) — no lo "arregla" en silencio', async () => {
    const insert = mockInsert({ data: null, error: null })
    await expect(createDiscountCode({ code: 'madcarmo10', discountPercentage: 10 })).rejects.toThrow(/solo puede contener/)
    expect(insert).not.toHaveBeenCalled()
  })

  it('rechaza un código con mayúsculas y minúsculas mezcladas (MadCarmo10)', async () => {
    const insert = mockInsert({ data: null, error: null })
    await expect(createDiscountCode({ code: 'MadCarmo10', discountPercentage: 10 })).rejects.toThrow(/solo puede contener/)
    expect(insert).not.toHaveBeenCalled()
  })

  it('rechaza un código con guión (VERANO-20)', async () => {
    const insert = mockInsert({ data: null, error: null })
    await expect(createDiscountCode({ code: 'VERANO-20', discountPercentage: 20 })).rejects.toThrow(/solo puede contener/)
    expect(insert).not.toHaveBeenCalled()
  })

  it('rechaza un código con espacios', async () => {
    const insert = mockInsert({ data: null, error: null })
    await expect(createDiscountCode({ code: 'VERANO 20', discountPercentage: 20 })).rejects.toThrow(/solo puede contener/)
    expect(insert).not.toHaveBeenCalled()
  })

  it('rechaza un código con caracteres especiales', async () => {
    const insert = mockInsert({ data: null, error: null })
    await expect(createDiscountCode({ code: 'VERANO_20!', discountPercentage: 20 })).rejects.toThrow(/solo puede contener/)
    expect(insert).not.toHaveBeenCalled()
  })

  it('rechaza porcentaje <= 0', async () => {
    const insert = mockInsert({ data: null, error: null })
    await expect(createDiscountCode({ code: 'VIP30', discountPercentage: 0 })).rejects.toThrow(/entre 1% y 100%/)
    expect(insert).not.toHaveBeenCalled()
  })

  it('rechaza porcentaje > 100', async () => {
    const insert = mockInsert({ data: null, error: null })
    await expect(createDiscountCode({ code: 'VIP30', discountPercentage: 150 })).rejects.toThrow(/entre 1% y 100%/)
    expect(insert).not.toHaveBeenCalled()
  })

  it('código duplicado (23505 del índice único upper(code)) -> "Este código ya existe."', async () => {
    mockInsert({ data: null, error: { code: '23505', message: 'duplicate key value' } })
    await expect(createDiscountCode({ code: 'MADCARMO10', discountPercentage: 10 })).rejects.toThrow('Este código ya existe.')
  })
})

describe('updateDiscountCode', () => {
  it('persiste código normalizado + porcentaje, sin tocar redenciones', async () => {
    const single = vi.fn().mockResolvedValue({ data: { ...ROW, code: 'VIP30', discount_value: 30 }, error: null })
    const select = vi.fn(() => ({ single }))
    const eq = vi.fn(() => ({ select }))
    const update = vi.fn(() => ({ eq }))
    const countEq = vi.fn().mockResolvedValue({ count: 0, error: null })
    const redSelect = vi.fn(() => ({ eq: countEq }))

    createAdminClientMock.mockReturnValue({
      from: vi.fn((table: string) =>
        table === 'discount_codes' ? { update } : { select: redSelect }
      ),
    })

    await updateDiscountCode('code-1', { code: '  VIP30 ', discountPercentage: 30 })

    expect(update).toHaveBeenCalledWith({ code: 'VIP30', discount_value: 30 })
  })
})

describe('setDiscountCodeActive', () => {
  it('actualiza active en la base de datos', async () => {
    const maybeSingle = vi.fn().mockResolvedValue({ data: { id: 'code-1' }, error: null })
    const select = vi.fn(() => ({ maybeSingle }))
    const eq = vi.fn(() => ({ select }))
    const update = vi.fn(() => ({ eq }))
    createAdminClientMock.mockReturnValue({ from: vi.fn(() => ({ update })) })

    await setDiscountCodeActive('code-1', false)

    expect(update).toHaveBeenCalledWith({ active: false })
  })
})

describe('deleteDiscountCode', () => {
  it('sin redenciones -> borra la fila', async () => {
    const countEq = vi.fn().mockResolvedValue({ count: 0, error: null })
    const redSelect = vi.fn(() => ({ eq: countEq }))
    const deleteEq = vi.fn().mockResolvedValue({ error: null })
    const del = vi.fn(() => ({ eq: deleteEq }))
    createAdminClientMock.mockReturnValue({
      from: vi.fn((table: string) => (table === 'discount_code_redemptions' ? { select: redSelect } : { delete: del })),
    })

    await deleteDiscountCode('code-1')

    expect(del).toHaveBeenCalled()
  })

  it('con redenciones históricas -> NO borra y explica que hay que desactivarlo (preserva el ledger)', async () => {
    const countEq = vi.fn().mockResolvedValue({ count: 3, error: null })
    const redSelect = vi.fn(() => ({ eq: countEq }))
    const del = vi.fn()
    createAdminClientMock.mockReturnValue({
      from: vi.fn((table: string) => (table === 'discount_code_redemptions' ? { select: redSelect } : { delete: del })),
    })

    await expect(deleteDiscountCode('code-1')).rejects.toThrow(/no puede eliminarse/i)
    expect(del).not.toHaveBeenCalled()
  })
})
