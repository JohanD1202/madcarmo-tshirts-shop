'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { type ActionState, errorMessage } from './action_state'
import { type BulkEditCapInput } from './admin_caps_bulk_edit_types'
import { getCap, updateCap } from '@/lib/services/caps_service'
import { setCapVariantStock } from '@/lib/services/stock_service'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'
import type { CapUpdate } from '@/types/database'

// Edita hasta N gorras EXISTENTES en una sola operación (Dashboard →
// selección múltiple → "Editar seleccionadas", ver BulkEditCapForm) — mismo
// patrón que bulkUpdateTshirtsAction, reducido: sin variantes/promoción que
// resolver (Gorras no tiene esos campos), pero sí color/colección/etiquetas
// además de name/description/price/gender_id.
export async function bulkUpdateCapsAction(input: BulkEditCapInput): Promise<ActionState & { updatedCount?: number }> {
  try {
    await requireAdmin()

    const { items } = input

    if (!Array.isArray(items) || items.length === 0) {
      return { error: 'No hay gorras seleccionadas para editar' }
    }

    for (const [index, item] of items.entries()) {
      const label = `Gorra ${index + 1}`
      if (!item.capId) return { error: `${label}: falta el identificador` }
      if (item.name !== undefined && !item.name.trim()) return { error: `${label}: el nombre es requerido` }
      if (item.price !== undefined && (!Number.isFinite(item.price) || item.price <= 0)) {
        return { error: `${label}: el precio debe ser un número mayor a 0` }
      }
      if (item.genderId !== undefined && !item.genderId) return { error: `${label}: selecciona un género` }
      if (item.color !== undefined || item.colorHex !== undefined) {
        if (!item.color?.trim() || !item.colorHex) return { error: `${label}: selecciona un color` }
      }
      if (item.categoryIds !== undefined && item.categoryIds.length === 0) {
        return { error: `${label}: selecciona una colección` }
      }
      if (item.stock !== undefined && parseVariantStockInput(item.stock) === null) {
        return { error: `${label}: ${INVALID_STOCK_ERROR}` }
      }
    }

    // Sin transacción real ni rollback — mismo criterio que
    // bulkUpdateTshirtsAction: cada gorra ya existía antes de esta
    // operación, así que un fallo a mitad del lote deja las anteriores ya
    // actualizadas y las siguientes sin tocar.
    for (const [index, item] of items.entries()) {
      const label = `Gorra ${index + 1}`

      const updates: CapUpdate = {}
      if (item.name !== undefined) updates.name = item.name.trim()
      if (item.description !== undefined) updates.description = item.description.trim()
      if (item.price !== undefined) updates.price = item.price
      if (item.genderId !== undefined) updates.gender_id = item.genderId
      if (item.color !== undefined) updates.color = item.color.trim()
      if (item.colorHex !== undefined) updates.color_hex = item.colorHex
      if (item.categoryIds !== undefined) updates.category_ids = item.categoryIds
      if (item.tagIds !== undefined) updates.tag_ids = item.tagIds
      if (item.madeToOrder !== undefined) updates.made_to_order = item.madeToOrder

      try {
        if (Object.keys(updates).length > 0) {
          await updateCap(item.capId, updates)
        }
        // Inventario: solo se toca si viene explícito (mismo criterio "clave
        // ausente = no tocar" que el resto de los campos de este input) — una
        // gorra solo tiene una variante, así que no hay riesgo de afectar
        // ninguna otra al fijarlo.
        if (item.stock !== undefined) {
          const cap = await getCap(item.capId)
          if (!cap) return { error: `${label}: la gorra ya no existe` }
          await setCapVariantStock(cap.cap_variants[0].id, parseVariantStockInput(item.stock) as number)
        }
      } catch (err) {
        return { error: `${label}: ${errorMessage(err, 'ocurrió un error al guardar los cambios')}` }
      }

      revalidatePath(`/admin/gorras/${item.capId}`)
    }

    revalidatePath('/admin/gorras')
    revalidatePath('/gorras')

    return {
      success: `${items.length} gorra${items.length === 1 ? '' : 's'} actualizada${items.length === 1 ? '' : 's'}`,
      updatedCount: items.length,
    }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar las gorras') }
  }
}
