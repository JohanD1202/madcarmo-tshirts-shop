import { describe, expect, it } from 'vitest'
import {
  addOrMergeItem,
  updateItemQuantity,
  removeCartItem,
  refreshItemsStock,
  comboAvailabilityKey,
  mergeCartsOnLogin,
  type CartItemAvailability,
} from './cart_utils'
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

describe('mergeCartsOnLogin — fusión del carrito de invitado con el de la cuenta al iniciar sesión', () => {
  it('sin carrito de cuenta previo: el resultado es exactamente el carrito de invitado', () => {
    const guestItems = [makeItem({ variantId: 'variant-xs', size: 'XS', quantity: 2 })]
    const result = mergeCartsOnLogin(guestItems, [])

    expect(result).toHaveLength(1)
    expect(result[0].quantity).toBe(2)
  })

  it('sin carrito de invitado: el resultado es exactamente el carrito ya guardado de la cuenta', () => {
    const accountItems = [makeItem({ variantId: 'variant-m', size: 'M', quantity: 1 })]
    const result = mergeCartsOnLogin([], accountItems)

    expect(result).toEqual(accountItems)
  })

  it('misma variante en ambos: suma cantidades en vez de duplicar la línea', () => {
    const guestItems = [makeItem({ variantId: 'variant-xs', size: 'XS', quantity: 2, stock: 10 })]
    const accountItems = [makeItem({ variantId: 'variant-xs', size: 'XS', quantity: 3, stock: 10 })]
    const result = mergeCartsOnLogin(guestItems, accountItems)

    expect(result).toHaveLength(1)
    expect(result[0].quantity).toBe(5)
  })

  it('variantes distintas en cada carrito: ambas líneas sobreviven, ninguna se descarta', () => {
    const guestItems = [makeItem({ variantId: 'variant-l', size: 'L', quantity: 1 })]
    const accountItems = [makeItem({ variantId: 'variant-m', size: 'M', quantity: 4 })]
    const result = mergeCartsOnLogin(guestItems, accountItems)

    expect(result).toHaveLength(2)
    expect(result.find((i) => i.variantId === 'variant-l')?.quantity).toBe(1)
    expect(result.find((i) => i.variantId === 'variant-m')?.quantity).toBe(4)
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

  it('una línea de combo nunca se busca en el mapa de tshirt/cap, aunque su variantId (=comboId) coincida por casualidad', () => {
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

// Inventario dinámico de Combos: refreshItemsStock también aplica
// disponibilidad real a líneas de combo, pero buscada por
// comboAvailabilityKey(comboId, talla) en un segundo mapa — nunca por
// variantId a secas, porque distintas tallas del mismo combo comparten el
// mismo variantId (= combo.id, ver types/cart.ts).
describe('refreshItemsStock — Combos (disponibilidad por comboId + talla)', () => {
  function comboAvailabilityMap(entries: [string, CartItemAvailability][]): Map<string, CartItemAvailability> {
    return new Map(entries)
  }

  it('talla disponible: actualiza stock/lowStock de la línea de combo sin tocar la cantidad si sigue cabiendo', () => {
    const items = [makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 2, stock: 10 })]
    const result = refreshItemsStock(
      items,
      new Map(),
      comboAvailabilityMap([[comboAvailabilityKey('combo-1', 'M'), { available: 5, isLowStock: false }]])
    )

    expect(result[0].quantity).toBe(2)
    expect(result[0].stock).toBe(5)
    expect(result[0].lowStock).toBe(false)
  })

  it('talla agotada (available=0): retira la línea de combo del carrito', () => {
    const items = [makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 1, stock: 10 })]
    const result = refreshItemsStock(
      items,
      new Map(),
      comboAvailabilityMap([[comboAvailabilityKey('combo-1', 'M'), { available: 0, isLowStock: false }]])
    )

    expect(result).toHaveLength(0)
  })

  it('reducción automática de cantidad: recorta al nuevo máximo disponible de esa talla, nunca lo sube', () => {
    const items = [makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 8, stock: 10 })]
    const result = refreshItemsStock(
      items,
      new Map(),
      comboAvailabilityMap([[comboAvailabilityKey('combo-1', 'M'), { available: 3, isLowStock: true }]])
    )

    expect(result[0].quantity).toBe(3)
  })

  it('dos tallas del mismo combo (mismo variantId) se actualizan de forma independiente, cada una con su propia disponibilidad', () => {
    const items = [
      makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 4, stock: 10 }),
      makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'L', quantity: 4, stock: 10 }),
    ]
    const result = refreshItemsStock(
      items,
      new Map(),
      comboAvailabilityMap([
        [comboAvailabilityKey('combo-1', 'M'), { available: 1, isLowStock: true }],
        [comboAvailabilityKey('combo-1', 'L'), { available: 6, isLowStock: false }],
      ])
    )

    const lineM = result.find((item) => item.size === 'M')
    const lineL = result.find((item) => item.size === 'L')
    expect(lineM?.quantity).toBe(1)
    expect(lineM?.lowStock).toBe(true)
    expect(lineL?.quantity).toBe(4)
    expect(lineL?.stock).toBe(6)
  })

  it('talla NO gestionada (ausente del mapa de combos, ej. ningún componente tiene stock cargado): deja la línea intacta', () => {
    const items = [makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 3, stock: 10 })]
    const result = refreshItemsStock(items, new Map(), new Map())

    expect(result).toEqual(items)
  })

  it('sin tercer argumento (llamador que solo tiene disponibilidad de tshirt/cap): las líneas de combo quedan intactas, no revienta', () => {
    const items = [makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 3, stock: 10 })]
    const result = refreshItemsStock(items, new Map())

    expect(result).toEqual(items)
  })

  // Caso E de la integración de Combos: combo + producto individual en el
  // mismo carrito — cada línea se refresca con su propia disponibilidad
  // (mapa distinto según el tipo) en una sola llamada a refreshItemsStock,
  // igual que ya ocurre hoy en prepare_wompi_payment (reserva atómica de
  // ambos, ver 20260913020000_prepare_wompi_payment_combo_stock.sql).
  it('carrito mixto combo + camiseta suelta: cada línea se actualiza con su propia disponibilidad, en el mapa correspondiente', () => {
    const items = [
      makeItem({ productType: 'combo', productId: 'combo-1', variantId: 'combo-1', color: '', size: 'M', quantity: 2, stock: 10 }),
      makeItem({ productType: 'tshirt', productId: 'tshirt-1', variantId: 'tshirt-variant-1', size: 'M', quantity: 3, stock: 10 }),
    ]
    const result = refreshItemsStock(
      items,
      new Map([['tshirt-variant-1', { available: 1, isLowStock: true }]]),
      comboAvailabilityMap([[comboAvailabilityKey('combo-1', 'M'), { available: 0, isLowStock: false }]])
    )

    // El combo se agota (available=0) y se retira; la camiseta suelta se
    // recorta a su nuevo máximo (1), sin que una interfiera con la otra.
    expect(result).toHaveLength(1)
    expect(result[0].productType).toBe('tshirt')
    expect(result[0].quantity).toBe(1)
  })
})
