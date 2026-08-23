import { describe, expect, it } from 'vitest'
import { computeDraftComboAvailability, formatDraftComboAvailability, isDraftComboOutOfStock, type DraftComboComponent } from './combo_draft_availability'
import type { TshirtVariantInventoryRow } from '@/lib/services/stock_service'

// `size` se tipa como `string` acá (no `Size`) porque las filas de gorra
// usan el tamaño real 'U' (ver cap_variants), fuera del union `Size` de
// camisetas — mismo cast que ya hace getCapVariantInventory en
// stock_service.ts.
function row(overrides: Partial<Omit<TshirtVariantInventoryRow, 'size'>> & { size?: string } = {}): TshirtVariantInventoryRow {
  return { color: 'Negro', size: 'S', available: 5, isManaged: true, ...overrides } as TshirtVariantInventoryRow
}

function tshirtComponent(overrides: Partial<DraftComboComponent> = {}): DraftComboComponent {
  return { quantity: 1, color: 'Negro', inventory: [row()], loading: false, ...overrides }
}

function capComponent(overrides: Partial<DraftComboComponent> = {}): DraftComboComponent {
  return { quantity: 1, color: null, inventory: [row({ size: 'U' })], loading: false, ...overrides }
}

describe('computeDraftComboAvailability', () => {
  it('caso del enunciado: una gorra con 1 unidad disponible limita el combo a 1, aunque las camisetas alcancen para más', () => {
    const tshirtA = tshirtComponent({ quantity: 2, color: 'Negro', inventory: [row({ color: 'Negro', size: 'S', available: 2 })] })
    const tshirtB = tshirtComponent({ quantity: 1, color: 'Blanco', inventory: [row({ color: 'Blanco', size: 'S', available: 2 })] })
    const capC = capComponent({ quantity: 1, inventory: [row({ color: 'Rojo', size: 'U', available: 1 })] })

    expect(computeDraftComboAvailability([tshirtA, tshirtB], [capC], ['S'])).toEqual({ status: 'limited', count: 1 })
  })

  it('sin ningún producto agregado: 0', () => {
    expect(computeDraftComboAvailability([], [], [])).toEqual({ status: 'limited', count: 0 })
  })

  it('un componente en 0 unidades agota el combo completo (0), aunque los demás tengan stock', () => {
    const tshirt = tshirtComponent({ inventory: [row({ available: 5 })] })
    const cap = capComponent({ inventory: [row({ size: 'U', available: 0 })] })

    expect(computeDraftComboAvailability([tshirt], [cap], ['S'])).toEqual({ status: 'limited', count: 0 })
  })

  it('mientras algún componente sigue cargando su inventario: loading, nunca un número parcial', () => {
    const loadingTshirt = tshirtComponent({ loading: true })
    expect(computeDraftComboAvailability([loadingTshirt], [], ['S'])).toEqual({ status: 'loading' })
  })

  it('camisetas incluidas pero sin ninguna talla seleccionada todavía: 0 (no se puede vender sin talla)', () => {
    const tshirt = tshirtComponent()
    expect(computeDraftComboAvailability([tshirt], [], [])).toEqual({ status: 'limited', count: 0 })
  })

  it('camiseta sin color elegido todavía: cuenta como 0 unidades para ese componente', () => {
    const tshirt = tshirtComponent({ color: null })
    expect(computeDraftComboAvailability([tshirt], [], ['S'])).toEqual({ status: 'limited', count: 0 })
  })

  it('talla seleccionada que no existe para el color elegido de una camiseta: 0', () => {
    const tshirt = tshirtComponent({ color: 'Negro', inventory: [row({ color: 'Negro', size: 'M', available: 10 })] })
    expect(computeDraftComboAvailability([tshirt], [], ['S'])).toEqual({ status: 'limited', count: 0 })
  })

  it('ningún componente gestionado todavía (available=null en todos): sin límite conocido', () => {
    const tshirt = tshirtComponent({ inventory: [row({ available: null, isManaged: false })] })
    const cap = capComponent({ inventory: [row({ size: 'U', available: null, isManaged: false })] })
    expect(computeDraftComboAvailability([tshirt], [cap], ['S'])).toEqual({ status: 'unlimited' })
  })

  it('cantidad configurada > 1 reduce el límite del componente (FLOOR(available / quantity))', () => {
    const tshirt = tshirtComponent({ quantity: 2, inventory: [row({ available: 5 })] })
    expect(computeDraftComboAvailability([tshirt], [], ['S'])).toEqual({ status: 'limited', count: 2 })
  })

  it('varias tallas seleccionadas: se muestra el peor caso (mínimo) entre todas', () => {
    const tshirt = tshirtComponent({
      color: 'Negro',
      inventory: [row({ color: 'Negro', size: 'S', available: 5 }), row({ color: 'Negro', size: 'M', available: 1 })],
    })
    expect(computeDraftComboAvailability([tshirt], [], ['S', 'M'])).toEqual({ status: 'limited', count: 1 })
  })

  it('combo sin camisetas (solo gorras): usa el sentinel universal, ignora `selectedSizes`', () => {
    const cap = capComponent({ inventory: [row({ size: 'U', available: 3 })] })
    expect(computeDraftComboAvailability([], [cap], [])).toEqual({ status: 'limited', count: 3 })
  })
})

describe('formatDraftComboAvailability', () => {
  it('formatea cada estado', () => {
    expect(formatDraftComboAvailability({ status: 'loading' })).toBe('Calculando...')
    expect(formatDraftComboAvailability({ status: 'limited', count: 4 })).toBe('4')
    expect(formatDraftComboAvailability({ status: 'unlimited' })).toContain('Sin límite')
  })
})

describe('isDraftComboOutOfStock', () => {
  it('true solo cuando el resultado es limited con count=0', () => {
    expect(isDraftComboOutOfStock({ status: 'limited', count: 0 })).toBe(true)
    expect(isDraftComboOutOfStock({ status: 'limited', count: 1 })).toBe(false)
    expect(isDraftComboOutOfStock({ status: 'loading' })).toBe(false)
    expect(isDraftComboOutOfStock({ status: 'unlimited' })).toBe(false)
  })
})
