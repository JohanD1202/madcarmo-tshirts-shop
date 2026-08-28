'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { type ActionState, errorMessage } from './action_state'
import { deleteCapAction } from './admin_caps_actions'
import { MAX_BULK_CAPS, type BulkCapCreateInput } from './admin_caps_bulk_types'
import { createCap, updateCap, addCapImage } from '@/lib/services/caps_service'
import { setCapVariantStock } from '@/lib/services/stock_service'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'

// Crea hasta MAX_BULK_CAPS gorras en una sola operación (ver "Carga Masiva",
// BulkCapForm) — mismo patrón que createTshirtsBulkAction (ver
// admin_tshirts_bulk_actions.ts): valida y aplica, gorra por gorra, cada item
// que ya llega con nombre/descripción/imágenes/precio/género/color/colección/
// etiquetas resueltos en el cliente. Reutiliza createCap/addCapImage
// (lib/services/caps_service.ts) — las mismas funciones que usa
// createCapAction — así que la talla universal 'U' se crea automáticamente
// para cada una (ver createCap), sin lógica nueva acá.
export async function createCapsBulkAction(input: BulkCapCreateInput): Promise<ActionState & { createdCount?: number }> {
  try {
    await requireAdmin()

    const { items } = input

    if (!Array.isArray(items) || items.length === 0) {
      return { error: 'Agrega al menos una gorra al lote' }
    }
    if (items.length > MAX_BULK_CAPS) {
      return { error: `No puedes importar más de ${MAX_BULK_CAPS} gorras por operación` }
    }

    type ValidatedItem = {
      capId: string
      name: string
      description: string
      images: string[]
      price: number
      stock: number
      genderId: string
      color: string
      colorHex: string
      categoryIds: string[]
      tagIds: string[]
      isVisible: boolean
      madeToOrder: boolean
    }

    const validatedItems: ValidatedItem[] = []
    const seenIds = new Set<string>()

    for (const [index, item] of items.entries()) {
      const label = `Gorra ${index + 1}`
      if (!item.capId) return { error: `${label}: falta el identificador` }
      if (seenIds.has(item.capId)) return { error: `${label}: identificador duplicado` }
      seenIds.add(item.capId)
      if (!item.name?.trim()) return { error: `${label}: el nombre es requerido` }
      if (!item.images?.[0]) return { error: `${label}: la imagen principal es requerida` }
      if (!item.images?.[1]) return { error: `${label}: la imagen secundaria es requerida` }
      if (!Number.isFinite(item.price) || item.price <= 0) {
        return { error: `${label}: el precio debe ser un número mayor a 0` }
      }
      if (!item.genderId) return { error: `${label}: selecciona un género` }
      if (!item.color?.trim() || !item.colorHex) return { error: `${label}: selecciona un color` }
      if (!item.categoryIds || item.categoryIds.length === 0) {
        return { error: `${label}: selecciona una colección` }
      }
      const stock = parseVariantStockInput(item.stock ?? '')
      if (stock === null) return { error: `${label}: ${INVALID_STOCK_ERROR}` }

      validatedItems.push({
        capId: item.capId,
        name: item.name.trim(),
        description: (item.description ?? '').trim(),
        images: item.images,
        price: item.price,
        stock,
        genderId: item.genderId,
        color: item.color.trim(),
        colorHex: item.colorHex,
        categoryIds: item.categoryIds,
        tagIds: item.tagIds ?? [],
        isVisible: item.isVisible ?? true,
        madeToOrder: item.madeToOrder ?? false,
      })
    }

    // Mismo criterio de rollback best-effort que createTshirtsBulkAction: sin
    // transacción real que abarque las N gorras, así que si una falla a
    // mitad del lote se revierten (best-effort) las que sí llegaron a
    // crearse en esta misma operación.
    const createdIds: string[] = []

    try {
      for (const item of validatedItems) {
        const cap = await createCap({
          id: item.capId,
          name: item.name,
          description: item.description,
          price: item.price,
          gender_id: item.genderId,
          color: item.color,
          color_hex: item.colorHex,
          category_ids: item.categoryIds,
          tag_ids: item.tagIds,
          made_to_order: item.madeToOrder,
        })
        createdIds.push(cap.id)

        // Mismo patrón que createCapAction: nace visible por defecto, solo se
        // corrige si el lote la marcó como oculta.
        if (!item.isVisible) {
          await updateCap(cap.id, { is_visible: false })
        }

        await setCapVariantStock(cap.variant.id, item.stock)
        await Promise.all(item.images.map((url, sequence) => addCapImage(cap.id, url, sequence)))
      }
    } catch (err) {
      await Promise.all(createdIds.map((id) => deleteCapAction(id).catch(() => undefined)))
      throw err
    }

    revalidatePath('/admin/gorras')
    revalidatePath('/gorras')

    return {
      success: `${items.length} gorra${items.length === 1 ? '' : 's'} creada${items.length === 1 ? '' : 's'}`,
      createdCount: items.length,
    }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear las gorras') }
  }
}
