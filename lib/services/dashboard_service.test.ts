import { afterEach, describe, expect, it, vi } from 'vitest'

// Cliente de Supabase falso en el límite (mismo criterio que
// combos_service.test.ts). promotions_service se mockea solo para sus dos
// funciones de conteo (que sí tocan la BD) — la agregación que se prueba
// aquí es la de getDashboardStats.
const { fromMock } = vi.hoisted(() => ({ fromMock: vi.fn() }))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({ from: fromMock }),
}))

vi.mock('@/lib/services/promotions_service', () => ({
  countTshirtsOnSale: vi.fn(async () => 2),
  countActivePromotions: vi.fn(async () => 3),
}))

const { getDashboardStats } = await import('./dashboard_service')

// Builder mínimo: `.select(...)` puede awaitarse directo o encadenar
// `.or()` / `.eq()`; todas las variantes resuelven al mismo resultado.
type Chainable = Promise<unknown> & { or: () => Chainable; eq: () => Chainable }
function resolved(value: Record<string, unknown>): Chainable {
  const p = Promise.resolve(value) as Chainable
  p.or = () => resolved(value)
  p.eq = () => resolved(value)
  return p
}

const COUNTS: Record<string, number> = {
  tshirt: 10,
  cap: 4,
  combo: 3,
  categories: 6,
  tags: 12,
  profiles: 25,
}

function installFromMock() {
  fromMock.mockImplementation((table: string) => ({
    select: (columns: string) => {
      if (table === 'tshirt' && columns === 'id, image(id)') {
        return resolved({ data: [{ image: [{ id: 'i1' }] }, { image: [] }], error: null })
      }
      return resolved({ count: COUNTS[table] ?? 0, error: null })
    },
  }))
}

afterEach(() => {
  vi.clearAllMocks()
})

describe('getDashboardStats', () => {
  it('cuenta camisetas, gorras, combos, colecciones, etiquetas y clientes; deriva total productos', async () => {
    installFromMock()

    const stats = await getDashboardStats()

    expect(stats.totalTshirts).toBe(10)
    expect(stats.totalCaps).toBe(4)
    expect(stats.totalCombos).toBe(3)
    // Total productos = camisetas + gorras + combos (nunca variantes ni imágenes).
    expect(stats.totalProducts).toBe(17)
    expect(stats.totalCategories).toBe(6) // Colecciones (tabla categories), no géneros
    expect(stats.totalTags).toBe(12)
    expect(stats.totalCustomers).toBe(25)
  })

  it('reutiliza promotions_service para "promociones activas" y "en Sale" (sin lógica paralela)', async () => {
    installFromMock()
    const { countActivePromotions } = await import('./promotions_service')

    const stats = await getDashboardStats()

    expect(stats.activePromotions).toBe(3)
    expect(stats.onSale).toBe(2)
    expect(countActivePromotions).toHaveBeenCalledTimes(1)
  })

  it('no hace una consulta por tarjeta: un conjunto fijo de queries en un solo lote', async () => {
    installFromMock()

    await getDashboardStats()

    // tshirt ×4 (total, sin descripción, ocultos, sin imagen) + cap + combo +
    // categories + tags + profiles = 9. No crece con el nº de tarjetas.
    expect(fromMock).toHaveBeenCalledTimes(9)
  })

  it('propaga el error de una consulta (no devuelve 0 falsos)', async () => {
    fromMock.mockImplementation((table: string) => ({
      select: (columns: string) => {
        if (table === 'tshirt' && columns === 'id, image(id)') {
          return resolved({ data: [], error: null })
        }
        if (table === 'cap') return resolved({ count: null, error: { message: 'boom', code: '42P01' } })
        return resolved({ count: COUNTS[table] ?? 0, error: null })
      },
    }))

    await expect(getDashboardStats()).rejects.toThrow('boom')
  })
})
