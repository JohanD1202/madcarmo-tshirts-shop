import { afterEach, describe, expect, it, vi } from 'vitest'

// getHeaderNavData (dropdown género -> tipo de producto -> colecciones, ver
// GenderNavLink en components/layout/Header.tsx): estos tests ejercitan el
// código REAL de header_nav_service.ts + categories_service.ts +
// genders_service.ts, solo con un cliente de Supabase falso en el límite
// (mismo criterio que combos_service.test.ts) — así se puede verificar que
// un tipo de producto (Camisetas/Gorras/Combos) solo aparece bajo un género
// cuando ese género+tipo tiene al menos una colección activa con producto
// visible, y que una colección solo aparece bajo el tipo+género real al que
// pertenece (no se "filtra" hacia otra combinación), sin depender de datos
// reales de Supabase.
const { fromMock } = vi.hoisted(() => ({
  fromMock: vi.fn(),
}))

vi.mock('@/lib/supabase/server', () => ({
  createClient: async () => ({
    from: fromMock,
  }),
}))

const { getHeaderNavData } = await import('./header_nav_service')

// Fake query builder genérico: soporta la forma exacta de encadenamiento
// que usan genders_service.ts/categories_service.ts sobre cada tabla
// (.select().eq().eq()..., .select().in().eq(...), .select().eq().maybeSingle()),
// filtrando en memoria por cada .eq()/.in() registrado. Las columnas con
// punto (ej. 'categories.active', el filtro dotted-path de PostgREST sobre
// la relación embebida) se ignoran acá a propósito: el filtro real de
// "colección activa" ya se vuelve a aplicar en categories_service.ts sobre
// el resultado de getCategories() (ver getCategoriesForGender), así que
// omitirlo en el mock no debilita la aserción de esta suite.
function table(rows: Record<string, unknown>[]) {
  return {
    select() {
      const eqFilters: [string, unknown][] = []
      let inFilter: [string, unknown[]] | undefined

      function resolveRows() {
        let result = rows
        for (const [col, val] of eqFilters) {
          if (col.includes('.')) continue
          result = result.filter((row) => row[col] === val)
        }
        if (inFilter) {
          const [col, vals] = inFilter
          result = result.filter((row) => vals.includes(row[col]))
        }
        return result
      }

      const builder = {
        eq(col: string, val: unknown) {
          eqFilters.push([col, val])
          return builder
        },
        in(col: string, vals: unknown[]) {
          inFilter = [col, vals]
          return builder
        },
        order() {
          return builder
        },
        maybeSingle() {
          const result = resolveRows()
          return Promise.resolve({ data: result[0] ?? null, error: null })
        },
        then(onFulfilled: (value: { data: unknown; error: null }) => unknown, onRejected?: (reason: unknown) => unknown) {
          return Promise.resolve({ data: resolveRows(), error: null }).then(onFulfilled, onRejected)
        },
      }

      return builder
    },
  }
}

type FixtureCategory = { id: string; slug: string; name: string; active: boolean; product_types: ('tshirt' | 'cap' | 'combo')[] }

function buildFixture() {
  const genders = [
    { id: 'g-hombre', slug: 'hombre', name: 'Hombre', display_order: 1 },
    { id: 'g-mujer', slug: 'mujer', name: 'Mujer', display_order: 2 },
    { id: 'g-ninos', slug: 'niños', name: 'Niños', display_order: 3 },
    { id: 'g-unisex', slug: 'unisex', name: 'Unisex', display_order: 4 },
  ]

  const categoryDefs: FixtureCategory[] = [
    { id: 'cat-urbano', slug: 'urbano', name: 'Urbano', active: true, product_types: ['tshirt'] },
    { id: 'cat-classic', slug: 'classic', name: 'Classic', active: true, product_types: ['cap'] },
    // Pertenece a AMBOS tipos a la vez (ver category_product_types) pero
    // solo tiene producto visible real bajo tshirt+mujer y cap+hombre —
    // confirma que la colección se filtra por la combinación real
    // género+tipo, no solo por su product_types declarado.
    { id: 'cat-multi', slug: 'multi', name: 'Multi', active: true, product_types: ['tshirt', 'cap'] },
    { id: 'cat-especial', slug: 'combo-especial', name: 'Combo Especial', active: true, product_types: ['combo'] },
    // Nunca debe aparecer: categoría desactivada, aunque tenga producto
    // visible asociado.
    { id: 'cat-oculta', slug: 'oculta', name: 'Oculta', active: false, product_types: ['tshirt'] },
  ]

  const categories = categoryDefs.map((c) => ({
    id: c.id,
    name: c.name,
    slug: c.slug,
    active: c.active,
    display_order: 0,
    category_product_types: c.product_types.map((product_type) => ({ product_type })),
  }))

  // Camisetas: t1 (hombre, visible) -> urbano; t2 (mujer, visible) -> multi;
  // t3 (hombre, visible) -> oculta (categoría inactiva, no debe aparecer).
  const tshirtGenders = [
    { tshirt_id: 't1', gender_id: 'g-hombre' },
    { tshirt_id: 't2', gender_id: 'g-mujer' },
    { tshirt_id: 't3', gender_id: 'g-hombre' },
  ]
  const tshirts = [
    { id: 't1', is_visible: true },
    { id: 't2', is_visible: true },
    { id: 't3', is_visible: true },
  ]
  const tshirtCategories = [
    { tshirt_id: 't1', category_id: 'cat-urbano' },
    { tshirt_id: 't2', category_id: 'cat-multi' },
    { tshirt_id: 't3', category_id: 'cat-oculta' },
  ]

  // Gorras: c1 (hombre, visible) -> multi; c2 (mujer, OCULTA) -> classic
  // (no debe contar: la gorra no es visible).
  const caps = [
    { id: 'c1', gender_id: 'g-hombre', is_visible: true },
    { id: 'c2', gender_id: 'g-mujer', is_visible: false },
  ]
  const capCategories = [
    { cap_id: 'c1', category_id: 'cat-multi' },
    { cap_id: 'c2', category_id: 'cat-classic' },
  ]

  // Combos: solo uno, visible, para niños.
  const combos = [{ id: 'combo1', gender_id: 'g-ninos', is_visible: true }]
  const comboCategories = [{ combo_id: 'combo1', category_id: 'cat-especial' }]

  return { genders, categories, tshirtGenders, tshirts, tshirtCategories, caps, capCategories, combos, comboCategories }
}

describe('getHeaderNavData', () => {
  afterEach(() => {
    vi.clearAllMocks()
  })

  it('arma género -> tipo de producto -> colecciones, filtrando por género+tipo+visibilidad+categoría activa reales', async () => {
    const fixture = buildFixture()

    fromMock.mockImplementation((tableName: string) => {
      switch (tableName) {
        case 'genders':
          return table(fixture.genders)
        case 'categories':
          return table(fixture.categories)
        case 'tshirt_genders':
          return table(fixture.tshirtGenders)
        case 'tshirt':
          return table(fixture.tshirts)
        case 'tshirt_categories':
          return table(fixture.tshirtCategories)
        case 'cap':
          return table(fixture.caps)
        case 'cap_categories':
          return table(fixture.capCategories)
        case 'combo':
          return table(fixture.combos)
        case 'combo_categories':
          return table(fixture.comboCategories)
        default:
          throw new Error(`Tabla no mockeada: ${tableName}`)
      }
    })

    const nav = await getHeaderNavData()
    const bySlug = new Map(nav.map((g) => [g.slug, g]))

    // Hombre: Camisetas (Urbano, sin Oculta) + Gorras (Multi). Sin Combos.
    const hombre = bySlug.get('hombre')!
    expect(hombre.productTypes.map((pt) => pt.type)).toEqual(['tshirt', 'cap'])
    expect(hombre.productTypes.find((pt) => pt.type === 'tshirt')!.collections.map((c) => c.slug)).toEqual(['urbano'])
    expect(hombre.productTypes.find((pt) => pt.type === 'cap')!.collections.map((c) => c.slug)).toEqual(['multi'])

    // Mujer: Camisetas (Multi). Sin Gorras (la única gorra de mujer no es
    // visible) ni Combos.
    const mujer = bySlug.get('mujer')!
    expect(mujer.productTypes.map((pt) => pt.type)).toEqual(['tshirt'])
    expect(mujer.productTypes.find((pt) => pt.type === 'tshirt')!.collections.map((c) => c.slug)).toEqual(['multi'])

    // Niños: solo Combos (Combo Especial).
    const ninos = bySlug.get('niños')!
    expect(ninos.productTypes.map((pt) => pt.type)).toEqual(['combo'])
    expect(ninos.productTypes[0].collections.map((c) => c.slug)).toEqual(['combo-especial'])

    // Unisex: sin ningún producto visible -> ningún tipo de producto.
    const unisex = bySlug.get('unisex')!
    expect(unisex.productTypes).toEqual([])

    // Orden fijo pedido por el negocio cuando hay más de un tipo presente
    // (Camisetas antes que Gorras antes que Combos).
    expect(hombre.productTypes.map((pt) => pt.label)).toEqual(['Camisetas', 'Gorras'])
  })
})
