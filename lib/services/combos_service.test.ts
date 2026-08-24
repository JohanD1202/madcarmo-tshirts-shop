import { afterEach, describe, expect, it, vi } from 'vitest'

// "Combos Asociados" (Admin -> Stock, ver ProductStockAdjustModal.tsx):
// estos tests ejercitan el código REAL de combos_service.ts +
// combos_datasource_impl.ts (nada de esa capa está mockeado), solo con un
// cliente de Supabase falso en el límite (mismo criterio que ya usa
// wompi_payment_actions.test.ts para mockear @/lib/supabase/server) — así
// se puede verificar tanto la forma de los datos devueltos como,
// específicamente, que NO se dispara una consulta por Combo encontrado
// (requisito explícito de la tarea: "evitar N+1 queries").
const { fromMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: fromMock,
  }),
}))

const { getCombosAssociatedWithTshirt, getCombosAssociatedWithCap } = await import('./combos_service')

// combo_tshirt_items/combo_cap_items: `.select('combo_id').eq(...)` se
// espera directamente (sin más chaining), así que `.eq()` debe resolver a
// una promesa — mismo patrón que ya usa reorder.test.ts para simular
// Supabase.
function junctionTable(rows: { combo_id: string }[]) {
  return {
    select: () => ({
      eq: async () => ({ data: rows, error: null }),
    }),
  }
}

// combo: `.select(SELECT_COLUMNS).eq('id', id).maybeSingle()` — la fila
// mínima que necesitan getCombosAssociatedWith* (id/name/reference/sizes) +
// mapComboToComposition (combo_tshirt_items/combo_cap_items con el
// producto anidado), sin los demás campos de Combo (no los toca este
// camino de código).
function comboTable(rowsById: Map<string, Record<string, unknown>>) {
  let calls = 0
  return {
    select: () => ({
      eq: (_column: string, id: string) => ({
        maybeSingle: async () => {
          calls++
          return { data: rowsById.get(id) ?? null, error: null }
        },
      }),
    }),
    get callCount() {
      return calls
    },
  }
}

function makeComboRow(overrides: Partial<Record<string, unknown>> = {}) {
  return {
    id: 'combo-1',
    name: 'Combo Street',
    reference: 'COMBO-MDC-0001',
    price: 99000,
    description: '',
    gender_id: 'gender-1',
    is_visible: true,
    combo_categories: [],
    combo_tags: [],
    combo_sizes: [{ size: 'S' }, { size: 'M' }],
    combo_tshirt_items: [],
    combo_cap_items: [],
    ...overrides,
  }
}

describe('getCombosAssociatedWithTshirt / getCombosAssociatedWithCap', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('camiseta sin Combos -> devuelve []', async () => {
    const combo = comboTable(new Map())
    fromMock.mockImplementation((table: string) => (table === 'combo_tshirt_items' ? junctionTable([]) : combo))

    const result = await getCombosAssociatedWithTshirt('tshirt-1')

    expect(result).toEqual([])
  })

  it('camiseta perteneciente a un solo Combo -> devuelve ese Combo con id/nombre/referencia/tallas y su composición completa', async () => {
    const comboRow = makeComboRow({
      combo_tshirt_items: [
        { id: 'cti-1', combo_id: 'combo-1', tshirt_id: 'tshirt-1', quantity: 1, color: 'blanco', tshirt: { name: 'Camiseta Urban', reference: 'MDC-0008' } },
      ],
    })
    const combo = comboTable(new Map([['combo-1', comboRow]]))
    fromMock.mockImplementation((table: string) => (table === 'combo_tshirt_items' ? junctionTable([{ combo_id: 'combo-1' }]) : combo))

    const result = await getCombosAssociatedWithTshirt('tshirt-1')

    expect(result).toEqual([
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
    ])
  })

  it('camiseta perteneciente a VARIOS Combos -> devuelve todos, y solo hace UNA consulta a combo por cada Combo distinto (sin N+1)', async () => {
    const comboRows = new Map([
      ['combo-1', makeComboRow({ id: 'combo-1', name: 'Combo Uno', reference: 'COMBO-MDC-0001' })],
      ['combo-2', makeComboRow({ id: 'combo-2', name: 'Combo Dos', reference: 'COMBO-MDC-0002' })],
    ])
    const combo = comboTable(comboRows)
    fromMock.mockImplementation((table: string) =>
      table === 'combo_tshirt_items' ? junctionTable([{ combo_id: 'combo-1' }, { combo_id: 'combo-2' }]) : combo
    )

    const result = await getCombosAssociatedWithTshirt('tshirt-1')

    expect(result.map((c) => c.id).sort()).toEqual(['combo-1', 'combo-2'])
    // Una sola consulta de "combo_id" + una consulta a `combo` POR CADA
    // combo distinto encontrado (2), nunca una consulta adicional por
    // cada uno (ej. una para metadatos y otra para composición) — ver
    // getCombosAssociatedByIds en combos_service.ts.
    expect(combo.callCount).toBe(2)
  })

  it('combo con camiseta Y gorra a la vez -> ambos componentes llegan en la misma composición', async () => {
    const comboRow = makeComboRow({
      combo_tshirt_items: [
        { id: 'cti-1', combo_id: 'combo-1', tshirt_id: 'tshirt-1', quantity: 2, color: 'negro', tshirt: { name: 'Camiseta Urban', reference: 'MDC-0008' } },
      ],
      combo_cap_items: [
        { id: 'cci-1', combo_id: 'combo-1', cap_id: 'cap-1', quantity: 1, cap: { name: 'Gorra Classic', reference: 'MDCG-0003', color: 'negro', color_hex: '#000000' } },
      ],
    })
    const combo = comboTable(new Map([['combo-1', comboRow]]))
    fromMock.mockImplementation((table: string) => (table === 'combo_tshirt_items' ? junctionTable([{ combo_id: 'combo-1' }]) : combo))

    const result = await getCombosAssociatedWithTshirt('tshirt-1')

    expect(result[0].composition.tshirtItems).toEqual([{ id: 'cti-1', name: 'Camiseta Urban', reference: 'MDC-0008', quantity: 2, color: 'negro' }])
    expect(result[0].composition.capItems).toEqual([
      { id: 'cci-1', name: 'Gorra Classic', reference: 'MDCG-0003', quantity: 1, color: 'negro', color_hex: '#000000' },
    ])
  })

  it('gorra sin Combos -> devuelve []', async () => {
    const combo = comboTable(new Map())
    fromMock.mockImplementation((table: string) => (table === 'combo_cap_items' ? junctionTable([]) : combo))

    const result = await getCombosAssociatedWithCap('cap-1')

    expect(result).toEqual([])
  })

  it('gorra perteneciente a varios Combos -> devuelve todos con su referencia y composición', async () => {
    const comboRows = new Map([
      [
        'combo-1',
        makeComboRow({
          id: 'combo-1',
          name: 'Combo Uno',
          reference: 'COMBO-MDC-0001',
          combo_cap_items: [{ id: 'cci-1', combo_id: 'combo-1', cap_id: 'cap-1', quantity: 1, cap: { name: 'Gorra Classic', reference: 'MDCG-0003', color: 'negro', color_hex: '#000000' } }],
        }),
      ],
      [
        'combo-2',
        makeComboRow({
          id: 'combo-2',
          name: 'Combo Dos',
          reference: 'COMBO-MDC-0002',
          combo_cap_items: [{ id: 'cci-2', combo_id: 'combo-2', cap_id: 'cap-1', quantity: 3, cap: { name: 'Gorra Classic', reference: 'MDCG-0003', color: 'negro', color_hex: '#000000' } }],
        }),
      ],
    ])
    const combo = comboTable(comboRows)
    fromMock.mockImplementation((table: string) =>
      table === 'combo_cap_items' ? junctionTable([{ combo_id: 'combo-1' }, { combo_id: 'combo-2' }]) : combo
    )

    const result = await getCombosAssociatedWithCap('cap-1')

    expect(result.map((c) => c.reference).sort()).toEqual(['COMBO-MDC-0001', 'COMBO-MDC-0002'])
    expect(result.find((c) => c.id === 'combo-2')?.composition.capItems).toEqual([
      { id: 'cci-2', name: 'Gorra Classic', reference: 'MDCG-0003', quantity: 3, color: 'negro', color_hex: '#000000' },
    ])
  })
})
