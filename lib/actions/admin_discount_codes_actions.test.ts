import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'

// admin_discount_codes_actions.ts: cada mutación llama a requireAdmin() ANTES
// de tocar nada (requisito 11) y la validación de formato/rango se repite acá
// (no se confía en el cliente, requisito 7). El acceso real a la tabla vive
// en admin_discount_codes_service.ts, mockeado en el límite.
const {
  requireAdminMock,
  listDiscountCodesMock,
  createDiscountCodeMock,
  updateDiscountCodeMock,
  setDiscountCodeActiveMock,
  deleteDiscountCodeMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  listDiscountCodesMock: vi.fn(),
  createDiscountCodeMock: vi.fn(),
  updateDiscountCodeMock: vi.fn(),
  setDiscountCodeActiveMock: vi.fn(),
  deleteDiscountCodeMock: vi.fn(),
}))

vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }))
vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/services/admin_discount_codes_service', () => ({
  listDiscountCodes: listDiscountCodesMock,
  createDiscountCode: createDiscountCodeMock,
  updateDiscountCode: updateDiscountCodeMock,
  setDiscountCodeActive: setDiscountCodeActiveMock,
  deleteDiscountCode: deleteDiscountCodeMock,
  MIN_DISCOUNT_PERCENTAGE: 1,
  MAX_DISCOUNT_PERCENTAGE: 100,
}))

const {
  listDiscountCodesAction,
  createDiscountCodeAction,
  updateDiscountCodeAction,
  setDiscountCodeActiveAction,
  deleteDiscountCodeAction,
} = await import('./admin_discount_codes_actions')

function fd(fields: Record<string, string>): FormData {
  const formData = new FormData()
  for (const [k, v] of Object.entries(fields)) formData.set(k, v)
  return formData
}

beforeEach(() => {
  requireAdminMock.mockResolvedValue({ id: 'admin-1' })
  listDiscountCodesMock.mockResolvedValue([])
  createDiscountCodeMock.mockResolvedValue(undefined)
  updateDiscountCodeMock.mockResolvedValue(undefined)
  setDiscountCodeActiveMock.mockResolvedValue(undefined)
  deleteDiscountCodeMock.mockResolvedValue(undefined)
})

afterEach(() => vi.clearAllMocks())

describe('autorización', () => {
  it('createDiscountCodeAction llama a requireAdmin ANTES de crear', async () => {
    await createDiscountCodeAction({}, fd({ code: 'VIP30', discount_percentage: '30' }))
    expect(requireAdminMock).toHaveBeenCalledTimes(1)
    expect(requireAdminMock.mock.invocationCallOrder[0]).toBeLessThan(createDiscountCodeMock.mock.invocationCallOrder[0])
  })

  it('sin ser admin -> error y no muta nada', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const create = await createDiscountCodeAction({}, fd({ code: 'VIP30', discount_percentage: '30' }))
    const update = await updateDiscountCodeAction({}, fd({ id: 'x', code: 'VIP30', discount_percentage: '30' }))
    const toggle = await setDiscountCodeActiveAction('x', false)
    const remove = await deleteDiscountCodeAction('x')

    expect(create.error).toBeTruthy()
    expect(update.error).toBeTruthy()
    expect(toggle.error).toBeTruthy()
    expect(remove.error).toBeTruthy()
    expect(createDiscountCodeMock).not.toHaveBeenCalled()
    expect(updateDiscountCodeMock).not.toHaveBeenCalled()
    expect(setDiscountCodeActiveMock).not.toHaveBeenCalled()
    expect(deleteDiscountCodeMock).not.toHaveBeenCalled()
  })
})

describe('listDiscountCodesAction', () => {
  it('devuelve los cupones del servicio', async () => {
    listDiscountCodesMock.mockResolvedValue([{ id: 'c1', code: 'MADCARMO10' }])
    const result = await listDiscountCodesAction()
    expect(result.codes).toHaveLength(1)
  })
})

describe('createDiscountCodeAction — validación server-side', () => {
  it('acepta un código ya en mayúsculas, lo recorta y lo pasa al servicio', async () => {
    const result = await createDiscountCodeAction({}, fd({ code: '  VIP30  ', discount_percentage: '30' }))
    expect(result.success).toBeTruthy()
    expect(createDiscountCodeMock).toHaveBeenCalledWith({ code: 'VIP30', discountPercentage: 30 })
  })

  it('rechaza minúsculas', async () => {
    const result = await createDiscountCodeAction({}, fd({ code: 'madcarmo10', discount_percentage: '10' }))
    expect(result.error).toMatch(/solo puede contener/)
    expect(createDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('rechaza espacios internos', async () => {
    const result = await createDiscountCodeAction({}, fd({ code: 'VERANO 20', discount_percentage: '20' }))
    expect(result.error).toMatch(/solo puede contener/)
    expect(createDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('rechaza caracteres inválidos', async () => {
    const result = await createDiscountCodeAction({}, fd({ code: 'VERANO-20', discount_percentage: '20' }))
    expect(result.error).toMatch(/solo puede contener/)
    expect(createDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('rechaza porcentaje <= 0', async () => {
    const result = await createDiscountCodeAction({}, fd({ code: 'VIP30', discount_percentage: '0' }))
    expect(result.error).toMatch(/entre 1% y 100%/)
    expect(createDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('rechaza porcentaje > 100', async () => {
    const result = await createDiscountCodeAction({}, fd({ code: 'VIP30', discount_percentage: '101' }))
    expect(result.error).toMatch(/entre 1% y 100%/)
    expect(createDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('rechaza porcentaje no numérico', async () => {
    const result = await createDiscountCodeAction({}, fd({ code: 'VIP30', discount_percentage: 'abc' }))
    expect(result.error).toBeTruthy()
    expect(createDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('propaga el error de código duplicado del servicio (AppError) tal cual', async () => {
    createDiscountCodeMock.mockRejectedValue(new AppError('Este código ya existe.', 'DUP', 400))
    const result = await createDiscountCodeAction({}, fd({ code: 'MADCARMO10', discount_percentage: '10' }))
    expect(result.error).toBe('Este código ya existe.')
  })
})

describe('updateDiscountCodeAction', () => {
  it('sin id -> error', async () => {
    const result = await updateDiscountCodeAction({}, fd({ code: 'VIP30', discount_percentage: '30' }))
    expect(result.error).toBeTruthy()
    expect(updateDiscountCodeMock).not.toHaveBeenCalled()
  })

  it('id + datos válidos -> actualiza', async () => {
    const result = await updateDiscountCodeAction({}, fd({ id: 'c1', code: 'VIP30', discount_percentage: '25' }))
    expect(result.success).toBeTruthy()
    expect(updateDiscountCodeMock).toHaveBeenCalledWith('c1', { code: 'VIP30', discountPercentage: 25 })
  })
})

describe('setDiscountCodeActiveAction', () => {
  it('activa/desactiva vía el servicio (la DB es la fuente de verdad)', async () => {
    await setDiscountCodeActiveAction('c1', false)
    expect(setDiscountCodeActiveMock).toHaveBeenCalledWith('c1', false)

    await setDiscountCodeActiveAction('c1', true)
    expect(setDiscountCodeActiveMock).toHaveBeenCalledWith('c1', true)
  })
})

describe('deleteDiscountCodeAction', () => {
  it('borra vía el servicio', async () => {
    const result = await deleteDiscountCodeAction('c1')
    expect(result.error).toBeUndefined()
    expect(deleteDiscountCodeMock).toHaveBeenCalledWith('c1')
  })

  it('cupón con redenciones -> el error del servicio se muestra (no se borra el histórico)', async () => {
    deleteDiscountCodeMock.mockRejectedValue(
      new AppError('Este cupón ya tiene compras asociadas y no puede eliminarse. Desactívalo para que no pueda volver a usarse.', 'FK', 400)
    )
    const result = await deleteDiscountCodeAction('c1')
    expect(result.error).toMatch(/no puede eliminarse/)
  })
})
