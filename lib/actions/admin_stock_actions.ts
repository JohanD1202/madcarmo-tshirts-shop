'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import {
  setTshirtVariantStock,
  setCapVariantStock,
  setLowStockThreshold,
  getAdminVariantStockRowsForProduct,
  getProductInventoryMovements,
  getTshirtVariantInventory,
  getCapVariantInventory,
} from '@/lib/services/stock_service'
import { getCombo } from '@/lib/services/combos_service'
import { computeDraftComboAvailability, sumRawComponentAvailability, type DraftComboAvailability } from '@/lib/combos/combo_draft_availability'
import type { AdminSetVariantStockResult, AdminVariantStockRow, InventoryMovement, StockProductType } from '@/types/database'
import { errorMessage } from './action_state'

export type SetVariantStockActionResult = {
  error?: string
  data?: AdminSetVariantStockResult
}

// requireAdmin() acá es la primera capa (falla rápido, evita el
// round-trip a Postgres para una sesión que ya sabemos que no es admin) —
// la capa real e irrenunciable es admin_set_tshirt_variant_stock, que
// vuelve a validar is_admin() adentro de la transacción (ver comentario de
// la migración): esta Server Action nunca podría, por sí sola, saltarse
// esa segunda validación aunque tuviera un bug.
export async function setTshirtVariantStockAction(
  variantId: string,
  newOnHand: number,
  note?: string
): Promise<SetVariantStockActionResult> {
  try {
    await requireAdmin()

    if (!Number.isInteger(newOnHand) || newOnHand < 0) {
      return { error: 'El stock físico debe ser un número entero mayor o igual a cero' }
    }

    const data = await setTshirtVariantStock(variantId, newOnHand, note)

    revalidatePath('/admin/stock')

    return { data }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el inventario') }
  }
}

// Fase 4A — copia exacta de setTshirtVariantStockAction, para gorras.
export async function setCapVariantStockAction(
  variantId: string,
  newOnHand: number,
  note?: string
): Promise<SetVariantStockActionResult> {
  try {
    await requireAdmin()

    if (!Number.isInteger(newOnHand) || newOnHand < 0) {
      return { error: 'El stock físico debe ser un número entero mayor o igual a cero' }
    }

    const data = await setCapVariantStock(variantId, newOnHand, note)

    revalidatePath('/admin/stock')

    return { data }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el inventario') }
  }
}

export type GetVariantStockRowsActionResult = {
  error?: string
  data?: AdminVariantStockRow[]
}

// Variantes reales (con su inventario actual) de UN producto — puebla el
// modal "Actualizar Stock" (ver ProductStockAdjustModal.tsx) al abrirlo.
export async function getAdminVariantStockRowsForProductAction(
  productType: StockProductType,
  productId: string
): Promise<GetVariantStockRowsActionResult> {
  try {
    await requireAdmin()

    const data = await getAdminVariantStockRowsForProduct(productType, productId)

    return { data }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al consultar las variantes de este producto') }
  }
}

export type GetProductInventoryMovementsActionResult = {
  error?: string
  data?: InventoryMovement[]
}

// Historial de movimientos de TODAS las variantes de un producto (ver
// getProductInventoryMovements) — reemplaza a la antigua
// getVariantInventoryMovementsAction (por variante, ver
// StockMovementsDrawer.tsx, eliminado): el historial ahora vive dentro del
// mismo modal "Actualizar Stock", a nivel de producto completo.
export async function getProductInventoryMovementsAction(
  productType: StockProductType,
  productId: string
): Promise<GetProductInventoryMovementsActionResult> {
  try {
    await requireAdmin()

    const data = await getProductInventoryMovements(productType, productId)

    return { data }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al consultar el historial de movimientos') }
  }
}

export type SetLowStockThresholdActionResult = {
  error?: string
  data?: number
}

// Fase 3 — mismo criterio de doble capa que setTshirtVariantStockAction:
// requireAdmin() acá, is_admin() de nuevo adentro de
// admin_set_low_stock_threshold. Compartido por camisetas y gorras desde
// Fase 4A (un único umbral).
export async function setLowStockThresholdAction(threshold: number): Promise<SetLowStockThresholdActionResult> {
  try {
    await requireAdmin()

    if (!Number.isInteger(threshold) || threshold < 0) {
      return { error: 'El umbral de últimas unidades debe ser un número entero mayor o igual a cero' }
    }

    const data = await setLowStockThreshold(threshold)

    revalidatePath('/admin/stock')

    return { data }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el umbral de últimas unidades') }
  }
}

// Resumen informativo de un Combo para su modal en Admin -> Stock (ver
// ComboStockModal.tsx) — "Camisetas"/"Gorras"/"Armables", los tres
// solo-lectura (un Combo nunca tiene inventario propio, no hay nada que
// actualizar acá). "Armables" reutiliza computeDraftComboAvailability TAL
// CUAL — la MISMA función que ya calcula "Combos Armables" en
// creación/edición (ComboForm.tsx vía ComboProductsPicker.tsx), nunca una
// fórmula distinta. "Camisetas"/"Gorras" son la suma de unidades físicas
// disponibles de esos componentes (sumRawComponentAvailability, ver
// combo_draft_availability.ts) — una lectura distinta y complementaria
// ("cuánta materia prima queda"), no otra forma de calcular "Armables".
export type ComboStockSummary = {
  comboName: string
  comboReference: string
  tshirtsAvailable: number | null
  capsAvailable: number | null
  armable: DraftComboAvailability
}

export type GetComboStockSummaryActionResult = {
  error?: string
  data?: ComboStockSummary
}

export async function getComboStockSummaryAction(comboId: string): Promise<GetComboStockSummaryActionResult> {
  try {
    await requireAdmin()

    const combo = await getCombo(comboId)
    if (!combo) return { error: 'El combo ya no existe' }

    const [tshirtInventories, capInventories] = await Promise.all([
      Promise.all(combo.combo_tshirt_items.map((item) => getTshirtVariantInventory(item.tshirt_id))),
      Promise.all(combo.combo_cap_items.map((item) => getCapVariantInventory(item.cap_id))),
    ])

    const tshirtComponents = combo.combo_tshirt_items.map((item, index) => ({
      quantity: item.quantity,
      color: item.color,
      inventory: tshirtInventories[index],
      loading: false,
    }))
    const capComponents = combo.combo_cap_items.map((item, index) => ({
      quantity: item.quantity,
      color: null,
      inventory: capInventories[index],
      loading: false,
    }))

    return {
      data: {
        comboName: combo.name,
        comboReference: combo.reference,
        tshirtsAvailable: sumRawComponentAvailability(tshirtComponents, combo.sizes),
        capsAvailable: sumRawComponentAvailability(capComponents, null),
        armable: computeDraftComboAvailability(tshirtComponents, capComponents, combo.sizes),
      },
    }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al calcular el inventario del combo') }
  }
}
