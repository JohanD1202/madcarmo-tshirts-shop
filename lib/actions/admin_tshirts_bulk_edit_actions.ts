'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { type ActionState, errorMessage } from './action_state'
import { type BulkEditInput } from './admin_tshirts_bulk_edit_types'
import { getTshirt, updateTshirt, deleteTshirtVariant, addTshirtVariants } from '@/lib/services/tshirts_service'
import { getPromotionsForTshirt, applyPromotionToTshirt, removePromotionTarget } from '@/lib/services/promotions_service'
import type { Size, TshirtUpdate } from '@/types/database'

function isValidSize(size: string): size is Size {
  return (SIZE_ORDER as readonly string[]).includes(size)
}

// Edita hasta N camisetas EXISTENTES en una sola operación (Dashboard →
// selección múltiple → "Editar seleccionadas", ver BulkEditForm): cada
// `item` trae solo los campos que el admin tocó para ESA camiseta
// (nombre/descripción — igual que updateTshirtAction, que ya distingue
// "no vino" de "vino vacío"), y `global` son los campos opt-in de
// "Configuración global" que se aplican por igual a TODAS las
// seleccionadas cuando están activados.
//
// Reutiliza las mismas funciones de servicio que ya usan
// updateTshirtAction/addVariantAction/deleteVariantAction/
// applyPromotionToTshirtAction/removePromotionTargetAction
// (lib/services/tshirts_service.ts, lib/services/promotions_service.ts) —
// no hay lógica de negocio nueva, solo el loop que las aplica por cada
// camiseta seleccionada. La gestión de imágenes NO pasa por esta acción:
// cada BulkEditCard reutiliza TshirtImagesManager tal cual, que persiste
// de inmediato contra la fila real (mismo comportamiento que la edición
// individual).
export async function bulkUpdateTshirtsAction(input: BulkEditInput): Promise<ActionState & { updatedCount?: number }> {
  try {
    await requireAdmin()

    const { items, global } = input

    if (!Array.isArray(items) || items.length === 0) {
      return { error: 'No hay camisetas seleccionadas para editar' }
    }

    const seenIds = new Set<string>()
    for (const [index, item] of items.entries()) {
      const label = `Camiseta ${index + 1}`
      if (!item.tshirtId) return { error: `${label}: falta el identificador` }
      if (seenIds.has(item.tshirtId)) return { error: `${label}: identificador duplicado` }
      seenIds.add(item.tshirtId)
      if (item.name !== undefined && !item.name.trim()) return { error: `${label}: el nombre es requerido` }
    }

    if (global.price.enabled && (!Number.isFinite(global.price.value) || global.price.value <= 0)) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }
    if (global.category.enabled) {
      if (!global.category.categoryIds || global.category.categoryIds.length === 0) {
        return { error: 'Selecciona una categoría' }
      }
      if (!global.category.genderIds || global.category.genderIds.length === 0) {
        return { error: 'Selecciona al menos un género' }
      }
    }

    // Mismas reglas que addVariantAction: color no vacío + talla dentro de
    // SIZE_ORDER, deduplicando color+talla repetidos (esto es una Server
    // Function alcanzable por POST directo — ver require_admin.ts).
    const dedupedVariants: { color: string; size: Size }[] = []
    if (global.variants.enabled) {
      if (!global.variants.value || global.variants.value.length === 0) {
        return { error: 'Selecciona al menos una variante (color y talla)' }
      }
      const seenVariants = new Set<string>()
      for (const variant of global.variants.value) {
        const color = variant.color?.trim()
        if (!color || !isValidSize(variant.size)) {
          return { error: 'Hay una variante inválida en la configuración global' }
        }
        const key = `${color.toLowerCase()}__${variant.size}`
        if (seenVariants.has(key)) continue
        seenVariants.add(key)
        dedupedVariants.push({ color, size: variant.size })
      }
    }

    // Sin transacción real que abarque las N camisetas ni rollback: a
    // diferencia de Carga Masiva (donde una fila a medio crear es basura
    // huérfana que conviene borrar), acá cada camiseta YA existía antes de
    // esta operación — un fallo a mitad del lote deja las anteriores ya
    // actualizadas y las siguientes sin tocar, lo cual es preferible a
    // revertir cambios válidos ya guardados. El error reportado indica en
    // qué camiseta se detuvo.
    for (const [index, item] of items.entries()) {
      const label = `Camiseta ${index + 1}`

      const updates: TshirtUpdate = {}
      if (item.name !== undefined) updates.name = item.name.trim()
      if (item.description !== undefined) updates.description = item.description.trim()
      if (global.price.enabled) updates.price = global.price.value
      if (global.category.enabled) {
        updates.category_ids = global.category.categoryIds
        updates.gender_ids = global.category.genderIds
        updates.tag_ids = global.category.tagIds ?? []
      }

      try {
        if (Object.keys(updates).length > 0) {
          await updateTshirt(item.tshirtId, updates)
        }

        if (global.variants.enabled || global.promotion.enabled) {
          const tshirt = await getTshirt(item.tshirtId)
          if (!tshirt) return { error: `${label}: la camiseta ya no existe` }

          if (global.variants.enabled) {
            await Promise.all(tshirt.tshirt_variants.map((variant) => deleteTshirtVariant(variant.id)))
            await addTshirtVariants(
              dedupedVariants.map((variant) => ({
                tshirt_id: item.tshirtId,
                color: variant.color,
                size: variant.size,
                available: true,
              }))
            )
          }

          if (global.promotion.enabled) {
            const applied = await getPromotionsForTshirt(
              item.tshirtId,
              tshirt.categories.map((category) => category.id),
              tshirt.tags.map((tag) => tag.id)
            )
            const manual = applied.find((promotion) => promotion.source === 'product')
            if (manual) await removePromotionTarget(manual.targetId)
            if (global.promotion.value) await applyPromotionToTshirt(global.promotion.value, item.tshirtId)
          }
        }
      } catch (err) {
        return { error: `${label}: ${errorMessage(err, 'ocurrió un error al guardar los cambios')}` }
      }

      revalidatePath(`/admin/camisetas/${item.tshirtId}`)
    }

    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return {
      success: `${items.length} camiseta${items.length === 1 ? '' : 's'} actualizada${items.length === 1 ? '' : 's'}`,
      updatedCount: items.length,
    }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar las camisetas') }
  }
}
