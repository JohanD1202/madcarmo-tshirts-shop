'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { type ActionState, errorMessage } from './action_state'
import { type BulkEditInput } from './admin_tshirts_bulk_edit_types'
import { getTshirt, updateTshirt, deleteTshirtVariants, addTshirtVariants } from '@/lib/services/tshirts_service'
import { setTshirtVariantStock } from '@/lib/services/stock_service'
import { getPromotionsForTshirt, applyPromotionToTshirt, removePromotionTarget } from '@/lib/services/promotions_service'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'
import { formatColorName } from '@/lib/utils/format_color_name'
import type { Size, TshirtUpdate } from '@/types/database'

function isValidSize(size: string): size is Size {
  return (SIZE_ORDER as readonly string[]).includes(size)
}

// Edita hasta N camisetas EXISTENTES en una sola operación (Dashboard →
// selección múltiple → "Editar seleccionadas", ver BulkEditForm): cada
// `item` ya llega con solo los campos que realmente cambian para ESA
// camiseta — resueltos en el cliente combinando el override individual de
// su tarjeta (ver DraftTshirtOverrides/TshirtFieldOverridesPanel, el mismo
// panel que usa Carga Masiva) con "Configuración global" cuando el campo
// está activado. Un campo ausente en `item` significa "no tocar".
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

    const { items } = input

    if (!Array.isArray(items) || items.length === 0) {
      return { error: 'No hay camisetas seleccionadas para editar' }
    }

    type ValidatedItem = {
      tshirtId: string
      name?: string
      description?: string
      price?: number
      categoryIds?: string[]
      genderIds?: string[]
      tagIds?: string[]
      variants?: { color: string; size: Size; stock: number }[]
      promotionId?: string | null
      madeToOrder?: boolean
    }

    const validatedItems: ValidatedItem[] = []
    const seenIds = new Set<string>()

    for (const [index, item] of items.entries()) {
      const label = `Camiseta ${index + 1}`
      if (!item.tshirtId) return { error: `${label}: falta el identificador` }
      if (seenIds.has(item.tshirtId)) return { error: `${label}: identificador duplicado` }
      seenIds.add(item.tshirtId)

      if (item.name !== undefined && !item.name.trim()) return { error: `${label}: el nombre es requerido` }
      if (item.price !== undefined && (!Number.isFinite(item.price) || item.price <= 0)) {
        return { error: `${label}: el precio debe ser un número mayor a 0` }
      }
      if (item.categoryIds !== undefined && item.categoryIds.length === 0) {
        return { error: `${label}: selecciona una colección` }
      }
      if (item.genderIds !== undefined && item.genderIds.length === 0) {
        return { error: `${label}: selecciona al menos un género` }
      }

      // Mismas reglas que addVariantAction: color no vacío + talla dentro de
      // SIZE_ORDER, deduplicando color+talla repetidos (esto es una Server
      // Function alcanzable por POST directo — ver require_admin.ts).
      let dedupedVariants: { color: string; size: Size; stock: number }[] | undefined
      if (item.variants !== undefined) {
        if (item.variants.length === 0) return { error: `${label}: selecciona al menos una variante (color y talla)` }
        dedupedVariants = []
        const seenVariants = new Set<string>()
        for (const variant of item.variants) {
          const rawColor = variant.color?.trim()
          if (!rawColor || !isValidSize(variant.size)) return { error: `${label}: hay una variante inválida` }
          // Normalizado ANTES de deduplicar/guardar (mismo motivo que en
          // createTshirtAction/createTshirtsBulkAction) — evita que dos
          // filas del mismo color con distinto casing queden como colores
          // separados al recrearse las variantes.
          const color = formatColorName(rawColor)
          // Editar variantes en Edición Masiva reemplaza TODAS las de la
          // camiseta (ver más abajo) — el inventario es obligatorio para
          // cada una, sin excepción.
          const stock = parseVariantStockInput(variant.stock ?? '')
          if (stock === null) return { error: `${label}: ${variant.color} ${variant.size} — ${INVALID_STOCK_ERROR}` }
          const key = `${color.toLowerCase()}__${variant.size}`
          if (seenVariants.has(key)) continue
          seenVariants.add(key)
          dedupedVariants.push({ color, size: variant.size, stock })
        }
      }

      validatedItems.push({
        tshirtId: item.tshirtId,
        name: item.name,
        description: item.description,
        price: item.price,
        categoryIds: item.categoryIds,
        genderIds: item.genderIds,
        tagIds: item.tagIds,
        variants: dedupedVariants,
        promotionId: item.promotionId,
        madeToOrder: item.madeToOrder,
      })
    }

    // Sin transacción real que abarque las N camisetas ni rollback: a
    // diferencia de Carga Masiva (donde una fila a medio crear es basura
    // huérfana que conviene borrar), acá cada camiseta YA existía antes de
    // esta operación — un fallo a mitad del lote deja las anteriores ya
    // actualizadas y las siguientes sin tocar, lo cual es preferible a
    // revertir cambios válidos ya guardados. El error reportado indica en
    // qué camiseta se detuvo.
    for (const [index, item] of validatedItems.entries()) {
      const label = `Camiseta ${index + 1}`

      const updates: TshirtUpdate = {}
      if (item.name !== undefined) updates.name = item.name.trim()
      if (item.description !== undefined) updates.description = item.description.trim()
      if (item.price !== undefined) updates.price = item.price
      if (item.categoryIds !== undefined) updates.category_ids = item.categoryIds
      if (item.genderIds !== undefined) updates.gender_ids = item.genderIds
      if (item.tagIds !== undefined) updates.tag_ids = item.tagIds
      if (item.madeToOrder !== undefined) updates.made_to_order = item.madeToOrder

      try {
        if (Object.keys(updates).length > 0) {
          await updateTshirt(item.tshirtId, updates)
        }

        if (item.variants !== undefined || item.promotionId !== undefined) {
          const tshirt = await getTshirt(item.tshirtId)
          if (!tshirt) return { error: `${label}: la camiseta ya no existe` }

          if (item.variants !== undefined) {
            // deleteTshirtVariants (lote): valida TODAS las variantes contra
            // historial de pedidos antes de borrar cualquiera (ver
            // assertTshirtVariantsDeletable en tshirts_service.ts) — si una
            // sola está protegida, ninguna se borra, en vez de un Promise.all
            // de eliminaciones independientes que podía dejar esta camiseta a
            // medias (algunas variantes viejas borradas, la protegida no,
            // antes de insertar el set nuevo).
            await deleteTshirtVariants(tshirt.tshirt_variants.map((variant) => variant.id))
            const insertedVariants = await addTshirtVariants(
              item.variants.map((variant) => ({
                tshirt_id: item.tshirtId,
                color: variant.color,
                size: variant.size,
                available: true,
              }))
            )
            // Las variantes se recrearon con ids nuevos (ON DELETE CASCADE ya
            // limpió sus filas de stock anteriores) — se fija el inventario
            // para cada una, emparejado por color+talla (no por índice).
            await Promise.all(
              item.variants.map((variant) => {
                const inserted = insertedVariants.find(
                  (iv) => iv.color.toLowerCase() === variant.color.toLowerCase() && iv.size === variant.size
                )
                if (!inserted) return undefined
                return setTshirtVariantStock(inserted.id, variant.stock)
              })
            )
          }

          if (item.promotionId !== undefined) {
            const applied = await getPromotionsForTshirt(
              item.tshirtId,
              tshirt.categories.map((category) => category.id),
              tshirt.tags.map((tag) => tag.id),
              tshirt.genders.map((gender) => gender.id)
            )
            const manual = applied.find((promotion) => promotion.source === 'product')
            if (manual) await removePromotionTarget(manual.targetId)
            if (item.promotionId) await applyPromotionToTshirt(item.promotionId, item.tshirtId)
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
