import { afterEach, describe, expect, it, vi } from 'vitest'
import { AppError } from '@/lib/errors/app_error'
import type { AdminSetVariantStockResult, InventoryMovement } from '@/types/database'

const {
  requireAdminMock,
  setTshirtVariantStockMock,
  setCapVariantStockMock,
  getVariantInventoryMovementsMock,
  setLowStockThresholdMock,
  revalidatePathMock,
} = vi.hoisted(() => ({
  requireAdminMock: vi.fn(),
  setTshirtVariantStockMock: vi.fn(),
  setCapVariantStockMock: vi.fn(),
  getVariantInventoryMovementsMock: vi.fn(),
  setLowStockThresholdMock: vi.fn(),
  revalidatePathMock: vi.fn(),
}))

vi.mock('@/lib/auth/require_admin', () => ({ requireAdmin: requireAdminMock }))
vi.mock('@/lib/services/stock_service', () => ({
  setTshirtVariantStock: setTshirtVariantStockMock,
  setCapVariantStock: setCapVariantStockMock,
  getVariantInventoryMovements: getVariantInventoryMovementsMock,
  setLowStockThreshold: setLowStockThresholdMock,
}))
vi.mock('next/cache', () => ({ revalidatePath: revalidatePathMock }))

const { setTshirtVariantStockAction, setCapVariantStockAction, getVariantInventoryMovementsAction, setLowStockThresholdAction } =
  await import('./admin_stock_actions')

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

describe('getVariantInventoryMovementsAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('rechaza la consulta si el usuario no es administrador', async () => {
    requireAdminMock.mockRejectedValue(new AppError('No autorizado', 'FORBIDDEN', 403))

    const result = await getVariantInventoryMovementsAction('tshirt', 'variant-1')

    expect(result.error).toBe('No autorizado')
    expect(getVariantInventoryMovementsMock).not.toHaveBeenCalled()
  })

  it('devuelve el historial de movimientos de una camiseta para un administrador', async () => {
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
      },
    ]
    getVariantInventoryMovementsMock.mockResolvedValue(movements)

    const result = await getVariantInventoryMovementsAction('tshirt', 'variant-1')

    expect(getVariantInventoryMovementsMock).toHaveBeenCalledWith('tshirt', 'variant-1')
    expect(result).toEqual({ data: movements })
  })

  it('devuelve el historial de movimientos de una gorra para un administrador (Fase 4A)', async () => {
    requireAdminMock.mockResolvedValue({ id: 'admin-1' })
    const movements: InventoryMovement[] = [
      {
        id: 'movement-2',
        variant_id: 'cap-variant-1',
        product_type: 'cap',
        movement_type: 'restock',
        quantity_delta: 6,
        order_id: null,
        reservation_id: null,
        created_by: 'admin-1',
        note: 'Carga inicial',
        created_at: '2026-08-20T10:00:00Z',
      },
    ]
    getVariantInventoryMovementsMock.mockResolvedValue(movements)

    const result = await getVariantInventoryMovementsAction('cap', 'cap-variant-1')

    expect(getVariantInventoryMovementsMock).toHaveBeenCalledWith('cap', 'cap-variant-1')
    expect(result).toEqual({ data: movements })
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
