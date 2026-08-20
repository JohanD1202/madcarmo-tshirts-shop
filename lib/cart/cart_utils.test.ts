import { describe, expect, it } from 'vitest'
import { addOrMergeItem, updateItemQuantity, removeCartItem, refreshItemsStock, type CartItemAvailability } from './cart_utils'
import type { CartItem } from '@/types/cart'

function makeItem(overrides: Partial<CartItem> = {}): CartItem {
  return {
    productType: 'tshirt',
    productId: 'tshirt-1',
    variantId: 'variant-xs',
    name: 'Camiseta X',
    reference: 'MDC-0001',
    color: 'Negro',
    size: 'XS',
    price: 50000,
    originalPrice: 50000,
    freeShipping: false,
    image: '/image.png',
    quantity: 1,
    stock: 10,
    ...overrides,
  }
}

describe('addOrMergeItem — talla XS y combinación con cantidad', () => {
  it('Caso 1/3: agrega una variante XS nueva con la cantidad indicada', () => {
    const items = addOrMergeItem([], makeItem({ size: 'XS', variantId: 'variant-xs', quantity: 3 }))
    expect(items).toHaveLength(1)
    expect(items[0].size).toBe('XS')
    expect(items[0].quantity).toBe(3)
  })

  it('Caso 2: agrega una variante M nueva (talla distinta de XS) sin arrastrar la anterior', () => {
    const items = addOrMergeItem([], makeItem({ size: 'M', variantId: 'variant-m', quantity: 1 }))
    expect(items).toHaveLength(1)
    expect(items[0].size).toBe('M')
  })

  it('Caso 4: cambiar de talla antes de agregar no mezcla cantidades entre variantes', () => {
    // M con cantidad 4, luego el usuario cambia a L y agrega — deben ser
    // líneas de carrito completamente independientes (variantId distinto).
    let items = addOrMergeItem([], makeItem({ size: 'L', variantId: 'variant-l', quantity: 4 }))
    items = addOrMergeItem(items, makeItem({ size: 'M', variantId: 'variant-m', quantity: 1 }))

    const lineL = items.find((i) => i.variantId === 'variant-l')
    const lineM = items.find((i) => i.variantId === 'variant-m')
    expect(lineL?.quantity).toBe(4)
    expect(lineM?.quantity).toBe(1)
  })

  it('consolida (no duplica línea) si se agrega la misma variante XS de nuevo', () => {
    let items = addOrMergeItem([], makeItem({ size: 'XS', variantId: 'variant-xs', quantity: 2 }))
    items = addOrMergeItem(items, makeItem({ size: 'XS', variantId: 'variant-xs', quantity: 3 }))

    expect(items).toHaveLength(1)
    expect(items[0].quantity).toBe(5)
  })

  it('respeta el límite de stock existente al agregar/consolidar (no inventa uno nuevo)', () => {
    let items = addOrMergeItem([], makeItem({ variantId: 'variant-xs', quantity: 8, stock: 10 }))
    items = addOrMergeItem(items, makeItem({ variantId: 'variant-xs', quantity: 8, stock: 10 }))

    expect(items[0].quantity).toBe(10)
  })
})

describe('updateItemQuantity', () => {
  it('aumenta y disminuye la cantidad de la línea correcta', () => {
    const items = [makeItem({ variantId: 'variant-xs', size: 'XS', quantity: 2 })]
    const increased = updateItemQuantity(items, 'tshirt', 'tshirt-1', 'variant-xs', 'XS', 5)
    expect(increased[0].quantity).toBe(5)

    const decreased = updateItemQuantity(increased, 'tshirt', 'tshirt-1', 'variant-xs', 'XS', 1)
    expect(decreased[0].quantity).toBe(1)
  })

  it('quita la línea si la cantidad baja a 0', () => {
    const items = [makeItem({ variantId: 'variant-xs', size: 'XS', quantity: 1 })]
    expect(updateItemQuantity(items, 'tshirt', 'tshirt-1', 'variant-xs', 'XS', 0)).toHaveLength(0)
  })
})

describe('removeCartItem', () => {
  it('elimina únicamente la variante indicada', () => {
    const items = [makeItem({ variantId: 'variant-xs', size: 'XS' }), makeItem({ variantId: 'variant-m', size: 'M' })]
    const result = removeCartItem(items, 'tshirt', 'tshirt-1', 'variant-xs', 'XS')
    expect(result).toHaveLength(1)
    expect(result[0].size).toBe('M')
  })
})

describe('Combo: mismo variantId, distinta talla (sin tabla de variantes propia)', () => {
  it('addOrMergeItem trata dos tallas del mismo combo como líneas independientes', () => {
    let items = addOrMergeItem(
      [],
      makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 1 })
    )
    items = addOrMergeItem(
      items,
      makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'L', quantity: 1 })
    )

    expect(items).toHaveLength(2)
  })

  it('actualizar/eliminar una talla del combo no afecta a la otra', () => {
    let items = addOrMergeItem(
      [],
      makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 1 })
    )
    items = addOrMergeItem(
      items,
      makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'L', quantity: 1 })
    )

    const updated = updateItemQuantity(items, 'combo', 'combo-1', 'combo-1', 'M', 3)
    expect(updated.find((i) => i.size === 'M')?.quantity).toBe(3)
    expect(updated.find((i) => i.size === 'L')?.quantity).toBe(1)

    const removed = removeCartItem(updated, 'combo', 'combo-1', 'combo-1', 'M')
    expect(removed).toHaveLength(1)
    expect(removed[0].size).toBe('L')
  })
})

// Fase 3 — refreshItemsStock: aplica disponibilidad real recién consultada
// (ver lib/services/stock_availability_service.ts) a las líneas del
// carrito. Cubre variante disponible, agotada, últimas unidades, no
// gestionada, y la reducción automática de cantidad al cambiar el stock.
describe('refreshItemsStock', () => {
  function availabilityMap(entries: [string, CartItemAvailability][]): Map<string, CartItemAvailability> {
    return new Map(entries)
  }

  it('variante disponible: actualiza stock/lowStock sin tocar la cantidad si sigue cabiendo', () => {
    const items = [makeItem({ variantId: 'variant-xs', quantity: 3, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([['variant-xs', { available: 7, isLowStock: false }]]))

    expect(result).toHaveLength(1)
    expect(result[0].quantity).toBe(3)
    expect(result[0].stock).toBe(7)
    expect(result[0].lowStock).toBe(false)
  })

  it('variante agotada (available=0): retira la línea del carrito', () => {
    const items = [makeItem({ variantId: 'variant-xs', quantity: 2, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([['variant-xs', { available: 0, isLowStock: false }]]))

    expect(result).toHaveLength(0)
  })

  it('últimas unidades: marca lowStock=true sin alterar una cantidad que todavía cabe', () => {
    const items = [makeItem({ variantId: 'variant-xs', quantity: 1, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([['variant-xs', { available: 2, isLowStock: true }]]))

    expect(result[0].lowStock).toBe(true)
    expect(result[0].stock).toBe(2)
    expect(result[0].quantity).toBe(1)
  })

  it('reducción automática de cantidad: recorta al nuevo máximo disponible, nunca lo sube', () => {
    const items = [makeItem({ variantId: 'variant-xs', quantity: 8, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([['variant-xs', { available: 3, isLowStock: true }]]))

    expect(result[0].quantity).toBe(3)
  })

  it('variante NO gestionada (ausente del mapa de disponibilidad): deja la línea intacta', () => {
    const items = [makeItem({ variantId: 'variant-xs', quantity: 5, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([]))

    expect(result).toEqual(items)
  })

  it('nunca toca líneas de combo (sin inventario real, ver Fase 1 sección 24), aunque su variantId coincida por casualidad', () => {
    const items = [makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', quantity: 4, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([['combo-1', { available: 1, isLowStock: true }]]))

    expect(result[0].quantity).toBe(4)
    expect(result[0].stock).toBe(10)
    expect(result[0].lowStock).toBeUndefined()
  })

  // Fase 4A: gorras usan la misma refreshItemsStock que camisetas, sin
  // ninguna rama de código separada.
  it('variante de gorra disponible: se actualiza igual que una de camiseta', () => {
    const items = [makeItem({ productType: 'cap', variantId: 'cap-variant-1', quantity: 2, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([['cap-variant-1', { available: 5, isLowStock: false }]]))

    expect(result[0].stock).toBe(5)
    expect(result[0].quantity).toBe(2)
  })

  it('variante de gorra agotada: retira la línea igual que una de camiseta', () => {
    const items = [makeItem({ productType: 'cap', variantId: 'cap-variant-1', quantity: 1, stock: 10 })]
    const result = refreshItemsStock(items, availabilityMap([['cap-variant-1', { available: 0, isLowStock: false }]]))

    expect(result).toHaveLength(0)
  })

  it('carrito mixto camiseta+gorra: cada línea se actualiza con su propia disponibilidad en una sola llamada', () => {
    const items = [
      makeItem({ productType: 'tshirt', variantId: 'tshirt-variant-1', quantity: 3, stock: 10 }),
      makeItem({ productType: 'cap', variantId: 'cap-variant-1', quantity: 2, stock: 10 }),
    ]
    const result = refreshItemsStock(
      items,
      availabilityMap([
        ['tshirt-variant-1', { available: 1, isLowStock: true }],
        ['cap-variant-1', { available: 0, isLowStock: false }],
      ])
    )

    // La camiseta se recorta (quedaba 1), la gorra se retira (agotada).
    expect(result).toHaveLength(1)
    expect(result[0].variantId).toBe('tshirt-variant-1')
    expect(result[0].quantity).toBe(1)
    expect(result[0].lowStock).toBe(true)
  })
})
