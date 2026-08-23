import type { TshirtVariantInventoryRow } from '@/lib/services/stock_service'
import { UNIVERSAL_COMBO_SIZE, comboSizeKeys } from './combo_stock_status'

// "Combos disponibles" en NUEVO COMBO / EDITAR COMBO (ComboForm.tsx vía
// ComboProductsPicker.tsx): el mismo cálculo que get_combo_availability
// (ver 20260913010000_combo_derived_stock_availability.sql — mínimo entre
// FLOOR(stock_componente / cantidad) de todos los componentes), pero
// aplicado al BORRADOR del formulario (todavía no guardado en
// combo_tshirt_items/combo_cap_items), para que el Admin vea el impacto de
// agregar/quitar productos, cambiar cantidad/color o cambiar la talla antes
// de guardar. No se duplica esa función SQL para el storefront (sigue
// siendo la única fuente de verdad una vez el Combo existe, ver
// combo_stock_status.ts) — esto es exclusivamente para la vista previa del
// formulario de Admin.
export type DraftComboComponent = {
  quantity: number
  // Camiseta: color que el Admin fijó para este item (null = sin elegir
  // todavía). Gorra: siempre null — su único color real ya viene resuelto
  // dentro de `inventory` (una gorra no tiene ambigüedad de color).
  color: string | null
  // Camiseta: inventario completo del producto (todas sus variantes,
  // cualquier color/talla). Gorra: su única variante (ver
  // getCapVariantInventory) — como mucho una fila.
  inventory: TshirtVariantInventoryRow[]
  // true mientras este componente todavía no resolvió su inventario real
  // (ver ReferenceSlot.colorsLoading) — mientras cualquier componente esté
  // cargando, el resultado es 'loading', nunca un número parcial/erróneo.
  loading: boolean
}

export type DraftComboAvailability =
  | { status: 'loading' }
  // Ningún componente está gestionado todavía (available=null en todos) —
  // mismo significado que get_combo_availability.available=NULL: "sin
  // límite conocido", nunca se muestra un 0 inventado.
  | { status: 'unlimited' }
  | { status: 'limited'; count: number }

// Límite de combos que aporta UNA camiseta para una talla puntual — mismo
// criterio exacto que get_combo_availability: color sin elegir o talla
// inexistente para ese color cuentan como 0 unidades (nunca "ilimitado");
// variante no gestionada (available=null) no limita (se ignora al
// combinar); en cualquier otro caso, FLOOR(available / quantity).
function tshirtComponentLimit(component: DraftComboComponent, size: string): number | null {
  if (!component.color) return 0
  const row = component.inventory.find((r) => r.color === component.color && r.size === size)
  if (!row) return 0
  if (row.available === null) return null
  return Math.floor(row.available / component.quantity)
}

// Copia del criterio anterior para una gorra: independiente de la talla del
// combo (una gorra siempre usa su única variante 'U', ver
// getCapVariantInventory) — nunca restringe solo a camisetas, aplica a
// cualquier talla del combo, igual que get_combo_availability.
function capComponentLimit(component: DraftComboComponent): number | null {
  const row = component.inventory[0]
  if (!row) return 0
  if (row.available === null) return null
  return Math.floor(row.available / component.quantity)
}

// Combina los límites de todos los componentes que sí limitan (ignora los
// que devuelven null = "no gestionado, sin límite") con el mínimo — null
// cuando NINGUNO limita (sin límite conocido para esta talla).
function combineLimits(limits: (number | null)[]): number | null {
  let min: number | null = null
  for (const limit of limits) {
    if (limit === null) continue
    min = min === null ? limit : Math.min(min, limit)
  }
  return min
}

// selectedSizes = las tallas del combo actualmente elegidas en el
// formulario (SizeSelector de ComboProductsPicker.tsx) — [] si el combo no
// incluye ninguna camiseta. Cuando hay más de una talla seleccionada, se
// muestra el PEOR CASO (mínimo entre todas): un único número no puede
// representar tallas con distinta disponibilidad, y mostrar el peor caso es
// el criterio menos engañoso para el Admin (decisión de negocio, ver tarea
// "Combos disponibles").
export function computeDraftComboAvailability(
  tshirtItems: DraftComboComponent[],
  capItems: DraftComboComponent[],
  selectedSizes: string[]
): DraftComboAvailability {
  if (tshirtItems.length === 0 && capItems.length === 0) return { status: 'limited', count: 0 }
  if (tshirtItems.some((item) => item.loading) || capItems.some((item) => item.loading)) return { status: 'loading' }
  // El combo incluye camisetas pero el Admin todavía no eligió ninguna
  // talla: no hay nada que vender todavía (mismo criterio que "sin
  // componentes" más arriba), evita mostrar un número calculado solo con
  // las gorras que ignoraría por completo el stock de las camisetas.
  if (tshirtItems.length > 0 && selectedSizes.length === 0) return { status: 'limited', count: 0 }

  let overallMin: number | null = null

  for (const size of comboSizeKeys(selectedSizes)) {
    const tshirtLimits = size === UNIVERSAL_COMBO_SIZE ? [] : tshirtItems.map((item) => tshirtComponentLimit(item, size))
    const capLimits = capItems.map((item) => capComponentLimit(item))
    const sizeMin = combineLimits([...tshirtLimits, ...capLimits])

    if (sizeMin !== null) overallMin = overallMin === null ? sizeMin : Math.min(overallMin, sizeMin)
  }

  return overallMin === null ? { status: 'unlimited' } : { status: 'limited', count: Math.max(overallMin, 0) }
}

export function formatDraftComboAvailability(result: DraftComboAvailability): string {
  if (result.status === 'loading') return 'Calculando...'
  if (result.status === 'unlimited') return 'Sin límite (ningún producto incluido está gestionado en Stock todavía)'
  return String(result.count)
}

export function isDraftComboOutOfStock(result: DraftComboAvailability): boolean {
  return result.status === 'limited' && result.count === 0
}
