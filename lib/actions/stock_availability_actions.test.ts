import { afterEach, describe, expect, it, vi } from 'vitest'
import type { VariantAvailability } from '@/types/database'

const { getVariantAvailabilityMock } = vi.hoisted(() => ({
  getVariantAvailabilityMock: vi.fn(),
}))

vi.mock('@/lib/services/stock_availability_service', () => ({
  getVariantAvailability: getVariantAvailabilityMock,
}))

const { getVariantAvailabilityAction } = await import('./stock_availability_actions')

// Puente de lectura pública usado por CartProvider (refresco al montar) y
// PaymentMethodStep (refresco tras un fallo de reserva) — sin
// requireAdmin: get_tshirt_variant_availability/get_cap_variant_availability
// están otorgadas a anon+authenticated.
describe('getVariantAvailabilityAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('no llama al servicio si no se piden variantes de ningún tipo', async () => {
    const result = await getVariantAvailabilityAction([], [])

    expect(result).toEqual([])
    expect(getVariantAvailabilityMock).not.toHaveBeenCalled()
  })

  it('pasa los ids de camiseta y de gorra al servicio, y devuelve un arreglo (no un Map) combinado', async () => {
    const rows: VariantAvailability[] = [
      { variant_id: 'tshirt-variant-1', available: 3, is_out_of_stock: false, is_low_stock: true },
      { variant_id: 'cap-variant-1', available: 0, is_out_of_stock: true, is_low_stock: false },
    ]
    getVariantAvailabilityMock.mockResolvedValue(new Map(rows.map((r) => [r.variant_id, r])))

    const result = await getVariantAvailabilityAction(['tshirt-variant-1'], ['cap-variant-1'])

    expect(getVariantAvailabilityMock).toHaveBeenCalledWith(['tshirt-variant-1'], ['cap-variant-1'])
    expect(result).toEqual(expect.arrayContaining(rows))
    expect(result).toHaveLength(2)
  })

  it('funciona con solo camisetas (sin gorras)', async () => {
    const rows: VariantAvailability[] = [{ variant_id: 'tshirt-variant-1', available: 5, is_out_of_stock: false, is_low_stock: false }]
    getVariantAvailabilityMock.mockResolvedValue(new Map(rows.map((r) => [r.variant_id, r])))

    const result = await getVariantAvailabilityAction(['tshirt-variant-1'])

    expect(getVariantAvailabilityMock).toHaveBeenCalledWith(['tshirt-variant-1'], [])
    expect(result).toEqual(rows)
  })

  // E: "Checkout: refresh de stock funciona para gorras" — mismo camino que
  // el caso "solo camisetas" de arriba, con el arreglo de tshirt vacío y
  // solo ids de gorra (ver refreshStock en CartContext.tsx, que este action
  // respalda tanto al entrar a /carrito como al abrir el checkout).
  it('funciona con solo gorras (sin camisetas)', async () => {
    const rows: VariantAvailability[] = [{ variant_id: 'cap-variant-1', available: 1, is_out_of_stock: false, is_low_stock: true }]
    getVariantAvailabilityMock.mockResolvedValue(new Map(rows.map((r) => [r.variant_id, r])))

    const result = await getVariantAvailabilityAction([], ['cap-variant-1'])

    expect(getVariantAvailabilityMock).toHaveBeenCalledWith([], ['cap-variant-1'])
    expect(result).toEqual(rows)
  })
})
