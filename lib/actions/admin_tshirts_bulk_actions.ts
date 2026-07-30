'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { type ActionState, errorMessage } from './action_state'
import { deleteTshirtAction } from './admin_tshirts_actions'
import { MAX_BULK_TSHIRTS, type BulkCreateInput } from './admin_tshirts_bulk_types'
import { createTshirt, addTshirtImage, addTshirtVariants } from '@/lib/services/tshirts_service'
import { applyPromotionToTshirt } from '@/lib/services/promotions_service'
import type { Size } from '@/types/database'

function isValidSize(size: string): size is Size {
  return (SIZE_ORDER as readonly string[]).includes(size)
}

// Crea hasta MAX_BULK_TSHIRTS camisetas en una sola operación (ver "Carga
// Masiva", BulkTshirtForm): cada `item` del lote aporta nombre, descripción
// e imágenes propias; `config` es la misma información que ya comparte el
// CRUD individual (precio, categoría, género, etiquetas, variantes,
// promoción, ver TshirtForm/TshirtVariantsManager/TshirtPromotionsPanel) y
// se aplica por igual a todas.
//
// Reutiliza las mismas funciones de servicio que ya usan
// createTshirtAction/addTshirtImageAction/addVariantAction/
// applyPromotionToTshirtAction (lib/services/tshirts_service.ts,
// lib/services/promotions_service.ts) en vez de duplicar esa lógica — lo
// único nuevo acá es el loop que las combina por cada camiseta del lote.
export async function createTshirtsBulkAction(input: BulkCreateInput): Promise<ActionState & { createdCount?: number }> {
  try {
    await requireAdmin()

    const { items, config } = input

    if (!Array.isArray(items) || items.length === 0) {
      return { error: 'Agrega al menos una camiseta al lote' }
    }
    if (items.length > MAX_BULK_TSHIRTS) {
      return { error: `No puedes importar más de ${MAX_BULK_TSHIRTS} camisetas por operación` }
    }

    if (!Number.isFinite(config.price) || config.price <= 0) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }
    if (!config.categoryIds || config.categoryIds.length === 0) {
      return { error: 'Selecciona una categoría' }
    }
    if (!config.genderIds || config.genderIds.length === 0) {
      return { error: 'Selecciona al menos un género' }
    }
    if (!config.variants || config.variants.length === 0) {
      return { error: 'Selecciona al menos una variante (color y talla)' }
    }

    // Mismas reglas que addVariantAction: color no vacío + talla dentro de
    // SIZE_ORDER, deduplicando color+talla repetidos en vez de rechazarlos
    // (el picker de variantes no debería producir duplicados, pero esto es
    // una Server Function alcanzable por POST directo — ver require_admin.ts).
    const dedupedVariants: { color: string; size: Size }[] = []
    const seenVariants = new Set<string>()
    for (const variant of config.variants) {
      const color = variant.color?.trim()
      if (!color || !isValidSize(variant.size)) {
        return { error: 'Hay una variante inválida en la configuración global' }
      }
      const key = `${color.toLowerCase()}__${variant.size}`
      if (seenVariants.has(key)) continue
      seenVariants.add(key)
      dedupedVariants.push({ color, size: variant.size })
    }

    const seenIds = new Set<string>()
    for (const [index, item] of items.entries()) {
      const label = `Camiseta ${index + 1}`
      if (!item.tshirtId) return { error: `${label}: falta el identificador` }
      if (seenIds.has(item.tshirtId)) return { error: `${label}: identificador duplicado` }
      seenIds.add(item.tshirtId)
      if (!item.name?.trim()) return { error: `${label}: el nombre es requerido` }
      if (!item.description?.trim()) return { error: `${label}: la descripción es requerida` }
      if (!item.images?.[0]) return { error: `${label}: la imagen principal es requerida` }
    }

    // Sin transacción real que abarque las N camisetas (el mismo patrón que
    // ya usa deleteTshirtAction: varias llamadas independientes a Supabase,
    // no una única sentencia). Para no dejar datos a medias si una falla a
    // mitad del lote, se revierten (best-effort) las que sí llegaron a
    // crearse en esta misma operación, reutilizando deleteTshirtAction —
    // mismo cleanup que ya usa el CRUD individual (variantes, imágenes en
    // base de datos y en Storage, y la fila).
    const createdIds: string[] = []

    try {
      for (const item of items) {
        const tshirt = await createTshirt({
          id: item.tshirtId,
          name: item.name.trim(),
          description: item.description.trim(),
          price: config.price,
          category_ids: config.categoryIds,
          gender_ids: config.genderIds,
          tag_ids: config.tagIds,
        })
        createdIds.push(tshirt.id)

        await Promise.all(item.images.map((url, sequence) => addTshirtImage(tshirt.id, url, sequence)))

        await addTshirtVariants(
          dedupedVariants.map((variant) => ({
            tshirt_id: tshirt.id,
            color: variant.color,
            size: variant.size,
            available: true,
          }))
        )

        if (config.promotionId) {
          await applyPromotionToTshirt(config.promotionId, tshirt.id)
        }
      }
    } catch (err) {
      await Promise.all(createdIds.map((id) => deleteTshirtAction(id).catch(() => undefined)))
      throw err
    }

    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return {
      success: `${items.length} camiseta${items.length === 1 ? '' : 's'} creada${items.length === 1 ? '' : 's'}`,
      createdCount: items.length,
    }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear las camisetas') }
  }
}
