import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { ServerCartLine } from './cart_enrichment'

const h = vi.hoisted(() => ({
  getTshirt: vi.fn(),
  getCap: vi.fn(),
  getCombo: vi.fn(),
  getActivePromotionsForProducts: vi.fn(),
  getActivePromotionsForCaps: vi.fn(),
  getActivePromotionsForCombos: vi.fn(),
  getVariantAvailability: vi.fn(),
  getComboAvailability: vi.fn(),
}))

vi.mock('@/lib/services/tshirts_service', () => ({ getTshirt: h.getTshirt }))
vi.mock('@/lib/services/caps_service', () => ({ getCap: h.getCap }))
vi.mock('@/lib/services/combos_service', () => ({ getCombo: h.getCombo }))
vi.mock('@/lib/services/promotions_service', () => ({
  getActivePromotionsForProducts: h.getActivePromotionsForProducts,
  getActivePromotionsForCaps: h.getActivePromotionsForCaps,
  getActivePromotionsForCombos: h.getActivePromotionsForCombos,
}))
vi.mock('@/lib/services/stock_availability_service', () => ({
  getVariantAvailability: h.getVariantAvailability,
  getComboAvailability: h.getComboAvailability,
}))

const { enrichCartLines } = await import('./cart_enrichment')

beforeEach(() => {
  vi.clearAllMocks()
  h.getActivePromotionsForProducts.mockResolvedValue(new Map())
  h.getActivePromotionsForCaps.mockResolvedValue(new Map())
  h.getActivePromotionsForCombos.mockResolvedValue(new Map())
  h.getVariantAvailability.mockResolvedValue(new Map())
  h.getComboAvailability.mockResolvedValue(new Map())
})

function tshirt(overrides = {}) {
  return {
    id: 'tsh-1',
    name: 'Camiseta Uno',
    slug: 'camiseta-uno',
    reference: 'MDC-0001',
    price: 100000,
    categories: [{ id: 'cat-1' }],
    tags: [],
    genders: [{ id: 'g-1', slug: 'hombre' }],
    image: [{ url: '/tsh-1.webp' }],
    tshirt_variants: [{ id: 'var-1', color: 'Negro', size: 'M', available: true }],
    ...overrides,
  }
}

describe('enrichCartLines', () => {
  it('devuelve [] sin líneas', async () => {
    expect(await enrichCartLines([])).toEqual([])
  })

  it('camiseta: nombre/imagen/precio/color salen de la base de datos, no del cliente', async () => {
    h.getTshirt.mockResolvedValue(tshirt())
    const lines: ServerCartLine[] = [
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 3 },
    ]

    const [item] = await enrichCartLines(lines)

    expect(item).toMatchObject({
      productType: 'tshirt',
      productId: 'tsh-1',
      variantId: 'var-1',
      name: 'Camiseta Uno',
      slug: 'camiseta-uno',
      reference: 'MDC-0001',
      color: 'Negro',
      size: 'M',
      price: 100000,
      originalPrice: 100000,
      freeShipping: false,
      image: '/tsh-1.webp',
      quantity: 3,
    })
  })

  it('camiseta: pasa category/tag/gender ids a getActivePromotionsForProducts (herencia de promociones)', async () => {
    h.getTshirt.mockResolvedValue(
      tshirt({
        categories: [{ id: 'cat-1' }, { id: 'cat-2' }],
        tags: [{ id: 'tag-1' }],
        genders: [{ id: 'gen-1', slug: 'hombre' }],
      })
    )
    await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 1 },
    ])

    expect(h.getActivePromotionsForProducts).toHaveBeenCalledWith([
      { id: 'tsh-1', categoryIds: ['cat-1', 'cat-2'], tagIds: ['tag-1'], genderIds: ['gen-1'] },
    ])
  })

  it('camiseta: la promoción heredada (categoría/etiqueta/género) baja el precio igual que la directa', async () => {
    h.getTshirt.mockResolvedValue(tshirt())
    // getActivePromotionsForProducts ya resuelve directa + herencia y
    // devuelve la lista combinada por id de producto.
    h.getActivePromotionsForProducts.mockResolvedValue(
      new Map([['tsh-1', [{ id: 'promo-cat', discount_type: 'percentage', discount_value: 30 }]]])
    )
    const [item] = await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 1 },
    ])
    expect(item.originalPrice).toBe(100000)
    expect(item.price).toBe(70000)
  })

  it('camiseta: aplica la promoción vigente (computeDiscountedPrice real)', async () => {
    h.getTshirt.mockResolvedValue(tshirt())
    h.getActivePromotionsForProducts.mockResolvedValue(
      new Map([['tsh-1', [{ id: 'p1', discount_type: 'percentage', discount_value: 20 }]]])
    )
    const [item] = await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 1 },
    ])

    expect(item.originalPrice).toBe(100000)
    expect(item.price).toBe(80000)
  })

  it('camiseta: free_shipping activa freeShipping sin bajar el precio', async () => {
    h.getTshirt.mockResolvedValue(tshirt())
    h.getActivePromotionsForProducts.mockResolvedValue(
      new Map([['tsh-1', [{ id: 'p2', discount_type: 'free_shipping', discount_value: 0 }]]])
    )
    const [item] = await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 1 },
    ])
    expect(item.price).toBe(100000)
    expect(item.freeShipping).toBe(true)
  })

  it('camiseta: stock y lowStock salen de getVariantAvailability; ausente -> DEFAULT', async () => {
    h.getTshirt.mockResolvedValue(tshirt())
    h.getVariantAvailability.mockResolvedValue(
      new Map([['var-1', { variant_id: 'var-1', available: 2, is_low_stock: true, is_out_of_stock: false }]])
    )
    const [managed] = await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 1 },
    ])
    expect(managed.stock).toBe(2)
    expect(managed.lowStock).toBe(true)

    h.getVariantAvailability.mockResolvedValue(new Map())
    const [unmanaged] = await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 1 },
    ])
    expect(unmanaged.stock).toBe(10) // DEFAULT_VARIANT_STOCK
  })

  it('descarta la línea cuyo producto ya no existe', async () => {
    h.getTshirt.mockResolvedValue(null)
    const result = await enrichCartLines([
      { productType: 'tshirt', productId: 'ghost', variantId: 'v', size: 'M', quantity: 1 },
    ])
    expect(result).toEqual([])
  })

  it('descarta la línea cuya variante ya no existe en el producto', async () => {
    h.getTshirt.mockResolvedValue(tshirt())
    const result = await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'variante-borrada', size: 'M', quantity: 1 },
    ])
    expect(result).toEqual([])
  })

  it('gorra: sin promoción vigente -> precio plano, color a nivel de producto', async () => {
    h.getCap.mockResolvedValue({
      id: 'cap-1',
      name: 'Gorra Uno',
      slug: 'gorra-uno',
      reference: 'MDCG-0001',
      price: 45000,
      color: 'Azul',
      cap_images: [{ url: '/cap-1.webp' }],
      cap_variants: [{ id: 'cv-1', size: 'U' }],
    })
    const [item] = await enrichCartLines([
      { productType: 'cap', productId: 'cap-1', variantId: 'cv-1', size: 'U', quantity: 2 },
    ])
    expect(item).toMatchObject({
      productType: 'cap',
      name: 'Gorra Uno',
      color: 'Azul',
      price: 45000,
      originalPrice: 45000,
      freeShipping: false,
      quantity: 2,
    })
    // Las gorras resuelven su descuento por getActivePromotionsForCaps, no
    // por getActivePromotionsForProducts (ese es solo camisetas).
    expect(h.getActivePromotionsForProducts).not.toHaveBeenCalled()
  })

  it('gorra: aplica la promoción vigente (computeDiscountedPrice real)', async () => {
    h.getCap.mockResolvedValue({
      id: 'cap-1',
      name: 'Gorra Uno',
      slug: 'gorra-uno',
      reference: 'MDCG-0001',
      price: 45000,
      color: 'Azul',
      cap_images: [{ url: '/cap-1.webp' }],
      cap_variants: [{ id: 'cv-1', size: 'U' }],
    })
    h.getActivePromotionsForCaps.mockResolvedValue(
      new Map([['cap-1', [{ id: 'promo-cap', discount_type: 'percentage', discount_value: 20 }]]])
    )
    const [item] = await enrichCartLines([
      { productType: 'cap', productId: 'cap-1', variantId: 'cv-1', size: 'U', quantity: 1 },
    ])
    expect(item.price).toBe(36000)
    expect(item.originalPrice).toBe(45000)
  })

  it('combo: sin promoción vigente -> precio plano, variantId = combo.id, color vacío, stock por talla', async () => {
    h.getCombo.mockResolvedValue({
      id: 'combo-1',
      name: 'Combo Uno',
      slug: 'combo-uno',
      reference: 'MDCC-0001',
      price: 120000,
      combo_images: [{ url: '/combo-1.webp' }],
    })
    h.getComboAvailability.mockResolvedValue(
      new Map([['combo-1', new Map([['M', { combo_id: 'combo-1', size: 'M', available: 4, is_low_stock: false }]])]])
    )
    const [item] = await enrichCartLines([
      { productType: 'combo', productId: 'combo-1', variantId: 'combo-1', size: 'M', quantity: 1 },
    ])
    expect(item).toMatchObject({
      productType: 'combo',
      productId: 'combo-1',
      variantId: 'combo-1',
      color: '',
      size: 'M',
      price: 120000,
      originalPrice: 120000,
      freeShipping: false,
      stock: 4,
    })
    // Los combos resuelven su descuento por getActivePromotionsForCombos
    // (targeting directo por combo_id), nunca por Products/Caps.
    expect(h.getActivePromotionsForProducts).not.toHaveBeenCalled()
  })

  it('combo: aplica la promoción vigente (computeDiscountedPrice real, targeting directo por combo_id)', async () => {
    h.getCombo.mockResolvedValue({
      id: 'combo-1',
      name: 'Combo Uno',
      slug: 'combo-uno',
      reference: 'MDCC-0001',
      price: 120000,
      combo_images: [{ url: '/combo-1.webp' }],
    })
    h.getActivePromotionsForCombos.mockResolvedValue(
      new Map([['combo-1', [{ id: 'promo-combo', discount_type: 'percentage', discount_value: 25 }]]])
    )
    const [item] = await enrichCartLines([
      { productType: 'combo', productId: 'combo-1', variantId: 'combo-1', size: 'M', quantity: 1 },
    ])
    expect(item.price).toBe(90000)
    expect(item.originalPrice).toBe(120000)
  })

  it('preserva el orden de las líneas de entrada', async () => {
    h.getTshirt.mockResolvedValue(tshirt({ tshirt_variants: [
      { id: 'var-1', color: 'Negro', size: 'M', available: true },
      { id: 'var-2', color: 'Negro', size: 'L', available: true },
    ] }))
    const result = await enrichCartLines([
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-2', size: 'L', quantity: 1 },
      { productType: 'tshirt', productId: 'tsh-1', variantId: 'var-1', size: 'M', quantity: 1 },
    ])
    expect(result.map((i) => i.variantId)).toEqual(['var-2', 'var-1'])
  })
})
