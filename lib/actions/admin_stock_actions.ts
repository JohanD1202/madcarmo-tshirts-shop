'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import {
  setTshirtVariantStock,
  setCapVariantStock,
  setLowStockThreshold,
  getAdminVariantStockRowsForProduct,
  getAdminVariantStockRowsForProducts,
  getProductInventoryMovements,
} from '@/lib/services/stock_service'
import { getCombo, getCombosAssociatedWithTshirt, getCombosAssociatedWithCap, type AssociatedCombo } from '@/lib/services/combos_service'
import { computeDraftComboAvailability, sumRawComponentAvailability, type DraftComboAvailability, type DraftComboComponent } from '@/lib/combos/combo_draft_availability'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { getColorValue } from '@/lib/constants/color_map'
import type { AdminSetVariantStockResult, AdminVariantStockRow, InventoryMovement, Size, StockProductType } from '@/types/database'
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

export type GetAssociatedCombosActionResult = {
  error?: string
  data?: AssociatedCombo[]
}

// Combos que incluyen esta camiseta/gorra, con su composición completa —
// sección informativa "Combos Asociados" dentro de "Actualizar Stock" (ver
// ProductStockAdjustModal.tsx). Solo lectura: nunca modifica stock,
// reservas, ni la disponibilidad derivada del Combo — ver
// getCombosAssociatedWithTshirt/getCombosAssociatedWithCap
// (combos_service.ts), que hacen la consulta real. Nunca se llama para
// product_type='combo' (un Combo no tiene otros Combos asociados dentro de
// sí mismo; ese caso ni siquiera abre este modal, ver StockTable.tsx).
export async function getAssociatedCombosAction(
  productType: StockProductType,
  productId: string
): Promise<GetAssociatedCombosActionResult> {
  try {
    await requireAdmin()

    const data = productType === 'cap' ? await getCombosAssociatedWithCap(productId) : await getCombosAssociatedWithTshirt(productId)

    return { data }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al consultar los combos asociados') }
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

// Una camiseta o gorra incluida en un Combo, con las variantes reales
// (mismas AdminVariantStockRow que ya usa ProductStockAdjustModal, con
// variant_id/on_hand/reserved/is_managed) RELEVANTES para este Combo —
// nunca todo el catálogo de esa camiseta: para camisetas, solo el color que
// el Combo fijó (combo_tshirt_items.color) y las tallas que el Combo
// realmente vende (combo.sizes, mismo criterio exacto que
// sumRawComponentAvailability); para gorras, su única variante (siempre
// llega como mucho 1 fila). Editar estas filas es EXACTAMENTE lo mismo que
// editarlas desde ProductStockAdjustModal (misma Server Action de
// escritura, ver setTshirtVariantStockAction/setCapVariantStockAction) —
// solo cambia cuáles variantes se muestran juntas en un mismo modal.
export type ComboVariantStockItem = {
  itemId: string
  productId: string
  name: string
  reference: string
  color: string | null
  colorHex: string
  variants: AdminVariantStockRow[]
}

// Detalle completo del modal "Actualizar Stock" de un Combo (ver
// ComboStockModal.tsx): las variantes editables de cada camiseta/gorra
// incluida (`tshirts`/`caps`) + el resumen "Total Armables"/"Total
// Camisetas"/"Total Gorras" — "Total Armables" reutiliza
// computeDraftComboAvailability TAL CUAL (la MISMA función que ya calcula
// "Combos Armables" en creación/edición, ver ComboForm.tsx vía
// ComboProductsPicker.tsx); "Total Camisetas"/"Total Gorras" son la suma de
// unidades físicas de esos componentes (sumRawComponentAvailability) — una
// lectura distinta y complementaria, nunca otra forma de calcular
// "Armables". Ambos cálculos se recomputan enteros cada vez que se abre
// este modal (incluida una reapertura tras guardar cambios), así que
// siempre reflejan el inventario real más reciente.
export type ComboStockDetail = {
  comboName: string
  comboReference: string
  tshirts: ComboVariantStockItem[]
  caps: ComboVariantStockItem[]
  tshirtsAvailable: number | null
  capsAvailable: number | null
  armable: DraftComboAvailability
}

export type GetComboStockDetailActionResult = {
  error?: string
  data?: ComboStockDetail
}

// Adapta una AdminVariantStockRow (fila real, con variant_id/on_hand/
// reserved) al contrato que espera computeDraftComboAvailability/
// sumRawComponentAvailability (TshirtVariantInventoryRow: solo color/size/
// available/isManaged) — misma fila, dos formas de leerla: una para
// EDITAR (variant_id, on_hand), otra para CALCULAR (available, isManaged).
// Nunca se vuelve a consultar el inventario dos veces para esto.
function toInventoryRow(row: AdminVariantStockRow): { color: string; size: Size; available: number | null; isManaged: boolean } {
  return { color: row.color, size: row.size as Size, available: row.available, isManaged: row.is_managed }
}

export async function getComboStockDetailAction(comboId: string): Promise<GetComboStockDetailActionResult> {
  try {
    await requireAdmin()

    const combo = await getCombo(comboId)
    if (!combo) return { error: 'El combo ya no existe' }

    // Dos consultas en total (una por tipo), no una por ítem del combo —
    // misma función batched que ya usa Admin -> Stock para agregar el
    // inventario de N productos a la vez (ver buildTshirtStockRows/
    // buildCapStockRows en stock_service.ts), agrupada acá por product_id
    // para reconstruir "las filas de este ítem" sin volver a consultar el
    // inventario por separado para cada cosa (ver toInventoryRow). Varios
    // ítems del mismo combo pueden compartir tshirt_id/cap_id (mismo
    // producto en dos colores distintos): el Set deduplica el id en la
    // consulta, y cada ítem sigue filtrando después por su propio color.
    const tshirtIds = Array.from(new Set(combo.combo_tshirt_items.map((item) => item.tshirt_id)))
    const capIds = Array.from(new Set(combo.combo_cap_items.map((item) => item.cap_id)))

    const [tshirtRows, capRows] = await Promise.all([
      getAdminVariantStockRowsForProducts('tshirt', tshirtIds),
      getAdminVariantStockRowsForProducts('cap', capIds),
    ])

    const tshirtRowsByProduct = new Map<string, AdminVariantStockRow[]>()
    for (const row of tshirtRows) tshirtRowsByProduct.set(row.product_id, [...(tshirtRowsByProduct.get(row.product_id) ?? []), row])

    const capRowsByProduct = new Map<string, AdminVariantStockRow[]>()
    for (const row of capRows) capRowsByProduct.set(row.product_id, [...(capRowsByProduct.get(row.product_id) ?? []), row])

    const tshirtRowsByItem = combo.combo_tshirt_items.map((item) => tshirtRowsByProduct.get(item.tshirt_id) ?? [])
    const capRowsByItem = combo.combo_cap_items.map((item) => capRowsByProduct.get(item.cap_id) ?? [])

    const tshirts: ComboVariantStockItem[] = combo.combo_tshirt_items.map((item, index) => ({
      itemId: item.id,
      productId: item.tshirt_id,
      name: item.tshirt.name,
      reference: item.tshirt.reference,
      color: item.color,
      colorHex: getColorValue(item.color ?? ''),
      variants: tshirtRowsByItem[index]
        .filter((row) => row.color === item.color && combo.sizes.includes(row.size as Size))
        .sort((a, b) => SIZE_ORDER.indexOf(a.size as (typeof SIZE_ORDER)[number]) - SIZE_ORDER.indexOf(b.size as (typeof SIZE_ORDER)[number])),
    }))

    const caps: ComboVariantStockItem[] = combo.combo_cap_items.map((item, index) => ({
      itemId: item.id,
      productId: item.cap_id,
      name: item.cap.name,
      reference: item.cap.reference,
      color: item.cap.color,
      colorHex: item.cap.color_hex,
      variants: capRowsByItem[index],
    }))

    const tshirtComponents: DraftComboComponent[] = combo.combo_tshirt_items.map((item, index) => ({
      quantity: item.quantity,
      color: item.color,
      inventory: tshirtRowsByItem[index].map(toInventoryRow),
      loading: false,
    }))
    const capComponents: DraftComboComponent[] = combo.combo_cap_items.map((item, index) => ({
      quantity: item.quantity,
      color: null,
      inventory: capRowsByItem[index].map(toInventoryRow),
      loading: false,
    }))

    return {
      data: {
        comboName: combo.name,
        comboReference: combo.reference,
        tshirts,
        caps,
        tshirtsAvailable: sumRawComponentAvailability(tshirtComponents, combo.sizes),
        capsAvailable: sumRawComponentAvailability(capComponents, null),
        armable: computeDraftComboAvailability(tshirtComponents, capComponents, combo.sizes),
      },
    }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al calcular el inventario del combo') }
  }
}
