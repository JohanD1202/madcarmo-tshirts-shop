'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { setTshirtVariantStock, setCapVariantStock, getVariantInventoryMovements, setLowStockThreshold } from '@/lib/services/stock_service'
import type { AdminSetVariantStockResult, InventoryMovement, StockProductType } from '@/types/database'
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

export type GetVariantInventoryMovementsActionResult = {
  error?: string
  data?: InventoryMovement[]
}

export async function getVariantInventoryMovementsAction(
  productType: StockProductType,
  variantId: string
): Promise<GetVariantInventoryMovementsActionResult> {
  try {
    await requireAdmin()

    const data = await getVariantInventoryMovements(productType, variantId)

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
