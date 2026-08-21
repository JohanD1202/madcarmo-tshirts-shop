import { afterEach, describe, expect, it, vi } from 'vitest'
import type { ComboAvailability, VariantAvailability } from '@/types/database'

const { getVariantAvailabilityMock, getComboAvailabilityMock } = vi.hoisted(() => ({
  getVariantAvailabilityMock: vi.fn(),
  getComboAvailabilityMock: vi.fn(),
}))

vi.mock('@/lib/services/stock_availability_service', () => ({
  getVariantAvailability: getVariantAvailabilityMock,
  getComboAvailability: getComboAvailabilityMock,
}))

const { getVariantAvailabilityAction, getComboAvailabilityAction } = await import('./stock_availability_actions')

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

// Puente equivalente para Combos (ver getComboAvailability en
// stock_availability_service.ts) — usado por CartProvider (refresco de
// líneas de combo tras el primer render, ver refreshStock en
// CartContext.tsx). Igual criterio de lectura pública sin requireAdmin
// (get_combo_availability está otorgada a anon+authenticated).
describe('getComboAvailabilityAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('no llama al servicio si no se piden combos', async () => {
    const result = await getComboAvailabilityAction([])

    expect(result).toEqual([])
    expect(getComboAvailabilityMock).not.toHaveBeenCalled()
  })

  it('aplana el Map<combo_id, Map<size, ComboAvailability>> del servicio en un arreglo plano', async () => {
    const rowM: ComboAvailability = { combo_id: 'combo-1', size: 'M', available: 2, is_out_of_stock: false, is_low_stock: true }
    const rowL: ComboAvailability = { combo_id: 'combo-1', size: 'L', available: 0, is_out_of_stock: true, is_low_stock: false }
    const rowOther: ComboAvailability = { combo_id: 'combo-2', size: 'U', available: null, is_out_of_stock: false, is_low_stock: false }

    getComboAvailabilityMock.mockResolvedValue(
      new Map([
        ['combo-1', new Map([['M', rowM], ['L', rowL]])],
        ['combo-2', new Map([['U', rowOther]])],
      ])
    )

    const result = await getComboAvailabilityAction(['combo-1', 'combo-2'])

    expect(getComboAvailabilityMock).toHaveBeenCalledWith(['combo-1', 'combo-2'])
    expect(result).toEqual(expect.arrayContaining([rowM, rowL, rowOther]))
    expect(result).toHaveLength(3)
  })
})
