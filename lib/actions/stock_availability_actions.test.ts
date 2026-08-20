import { afterEach, describe, expect, it, vi } from 'vitest'
import type { TshirtVariantAvailability } from '@/types/database'

const { getTshirtVariantAvailabilityMock } = vi.hoisted(() => ({
  getTshirtVariantAvailabilityMock: vi.fn(),
}))

vi.mock('@/lib/services/stock_availability_service', () => ({
  getTshirtVariantAvailability: getTshirtVariantAvailabilityMock,
}))

const { getTshirtVariantAvailabilityAction } = await import('./stock_availability_actions')

// Puente de lectura pública usado por CartProvider (refresco al montar) y
// PaymentMethodStep (refresco tras un fallo de reserva) — sin
// requireAdmin: get_tshirt_variant_availability está otorgada a
// anon+authenticated (ver 20260908000000_public_stock_availability.sql).
describe('getTshirtVariantAvailabilityAction', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('no llama al servicio si no se piden variantes', async () => {
    const result = await getTshirtVariantAvailabilityAction([])

    expect(result).toEqual([])
    expect(getTshirtVariantAvailabilityMock).not.toHaveBeenCalled()
  })

  it('devuelve un arreglo (no un Map) con la disponibilidad de las variantes pedidas', async () => {
    const rows: TshirtVariantAvailability[] = [
      { variant_id: 'variant-1', available: 3, is_out_of_stock: false, is_low_stock: true },
      { variant_id: 'variant-2', available: 0, is_out_of_stock: true, is_low_stock: false },
    ]
    getTshirtVariantAvailabilityMock.mockResolvedValue(new Map(rows.map((r) => [r.variant_id, r])))

    const result = await getTshirtVariantAvailabilityAction(['variant-1', 'variant-2'])

    expect(getTshirtVariantAvailabilityMock).toHaveBeenCalledWith(['variant-1', 'variant-2'])
    expect(result).toEqual(expect.arrayContaining(rows))
    expect(result).toHaveLength(2)
  })
})
