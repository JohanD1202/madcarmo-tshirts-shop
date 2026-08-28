'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { type ActionState, errorMessage } from './action_state'
import { deleteTshirtAction } from './admin_tshirts_actions'
import { MAX_BULK_TSHIRTS, type BulkCreateInput } from './admin_tshirts_bulk_types'
import { createTshirt, updateTshirt, addTshirtImage, addTshirtVariants } from '@/lib/services/tshirts_service'
import { setTshirtVariantStock } from '@/lib/services/stock_service'
import { applyPromotionToTshirt } from '@/lib/services/promotions_service'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'
import { formatColorName } from '@/lib/utils/format_color_name'
import type { Size } from '@/types/database'

function isValidSize(size: string): size is Size {
  return (SIZE_ORDER as readonly string[]).includes(size)
}

// Crea hasta MAX_BULK_TSHIRTS camisetas en una sola operación (ver "Carga
// Masiva", BulkTshirtForm): cada `item` del lote ya llega con nombre,
// descripción, imágenes y los campos precio/categoría/género/etiquetas/
// variantes/promoción totalmente resueltos (override individual de la
// tarjeta si lo tiene — ver DraftTshirtOverrides en BulkTshirtCard.tsx — o
// el valor de "Configuración para todas las camisetas" si no). La
// resolución global-vs-individual ocurre en el cliente (BulkTshirtForm); acá
// solo se valida y aplica, camiseta por camiseta, exactamente igual que
// antes cuando todas compartían un único `config`.
//
// Reutiliza las mismas funciones de servicio que ya usan
// createTshirtAction/addTshirtImageAction/addVariantAction/
// applyPromotionToTshirtAction (lib/services/tshirts_service.ts,
// lib/services/promotions_service.ts) en vez de duplicar esa lógica — lo
// único nuevo acá es el loop que las combina por cada camiseta del lote.
export async function createTshirtsBulkAction(input: BulkCreateInput): Promise<ActionState & { createdCount?: number }> {
  try {
    await requireAdmin()

    const { items } = input

    if (!Array.isArray(items) || items.length === 0) {
      return { error: 'Agrega al menos una camiseta al lote' }
    }
    if (items.length > MAX_BULK_TSHIRTS) {
      return { error: `No puedes importar más de ${MAX_BULK_TSHIRTS} camisetas por operación` }
    }

    type ValidatedItem = {
      tshirtId: string
      name: string
      description: string
      images: string[]
      price: number
      categoryIds: string[]
      genderIds: string[]
      tagIds: string[]
      variants: { color: string; size: Size; stock: number }[]
      promotionId: string | null
      isVisible: boolean
      madeToOrder: boolean
    }

    const validatedItems: ValidatedItem[] = []
    const seenIds = new Set<string>()

    for (const [index, item] of items.entries()) {
      const label = `Camiseta ${index + 1}`
      if (!item.tshirtId) return { error: `${label}: falta el identificador` }
      if (seenIds.has(item.tshirtId)) return { error: `${label}: identificador duplicado` }
      seenIds.add(item.tshirtId)
      if (!item.name?.trim()) return { error: `${label}: el nombre es requerido` }
      if (!item.images?.[0]) return { error: `${label}: la imagen principal es requerida` }
      if (!item.images?.[1]) return { error: `${label}: la imagen secundaria es requerida` }
      if (!Number.isFinite(item.price) || item.price <= 0) {
        return { error: `${label}: el precio debe ser un número mayor a 0` }
      }
      if (!item.categoryIds || item.categoryIds.length === 0) return { error: `${label}: selecciona una colección` }
      if (!item.genderIds || item.genderIds.length === 0) return { error: `${label}: selecciona al menos un género` }
      if (!item.variants || item.variants.length === 0) {
        return { error: `${label}: selecciona al menos una variante (color y talla)` }
      }

      // Mismas reglas que addVariantAction: color no vacío + talla dentro de
      // SIZE_ORDER, deduplicando color+talla repetidos en vez de rechazarlos
      // (el picker de variantes no debería producir duplicados, pero esto es
      // una Server Function alcanzable por POST directo — ver require_admin.ts).
      // Inventario obligatorio por variante (ver parseVariantStockInput):
      // se valida acá, ANTES de crear nada, para que el lote sea todo-o-nada.
      const dedupedVariants: { color: string; size: Size; stock: number }[] = []
      const seenVariants = new Set<string>()
      for (const variant of item.variants) {
        const rawColor = variant.color?.trim()
        if (!rawColor || !isValidSize(variant.size)) {
          return { error: `${label}: hay una variante inválida` }
        }
        // Normalizado ANTES de deduplicar/guardar (mismo motivo que en
        // createTshirtAction) — así dos filas del mismo color con distinto
        // casing ("Negro"/"negro") en el lote quedan bajo la misma cadena
        // canónica, nunca como dos colores separados.
        const color = formatColorName(rawColor)
        const stock = parseVariantStockInput(variant.stock ?? '')
        if (stock === null) {
          return { error: `${label}: ${variant.color} ${variant.size} — ${INVALID_STOCK_ERROR}` }
        }
        const key = `${color.toLowerCase()}__${variant.size}`
        if (seenVariants.has(key)) continue
        seenVariants.add(key)
        dedupedVariants.push({ color, size: variant.size, stock })
      }

      validatedItems.push({
        tshirtId: item.tshirtId,
        name: item.name.trim(),
        description: (item.description ?? '').trim(),
        images: item.images,
        price: item.price,
        categoryIds: item.categoryIds,
        genderIds: item.genderIds,
        tagIds: item.tagIds ?? [],
        variants: dedupedVariants,
        promotionId: item.promotionId,
        isVisible: item.isVisible ?? true,
        madeToOrder: item.madeToOrder ?? false,
      })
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
      for (const item of validatedItems) {
        const tshirt = await createTshirt({
          id: item.tshirtId,
          name: item.name,
          description: item.description,
          price: item.price,
          category_ids: item.categoryIds,
          gender_ids: item.genderIds,
          tag_ids: item.tagIds,
          made_to_order: item.madeToOrder,
        })
        createdIds.push(tshirt.id)

        // Mismo patrón que createTshirtAction: la fila nace visible por
        // defecto (columna is_visible DEFAULT TRUE), solo se corrige si el
        // lote la marcó como oculta.
        if (!item.isVisible) {
          await updateTshirt(tshirt.id, { is_visible: false })
        }

        await Promise.all(item.images.map((url, sequence) => addTshirtImage(tshirt.id, url, sequence)))

        const insertedVariants = await addTshirtVariants(
          item.variants.map((variant) => ({
            tshirt_id: tshirt.id,
            color: variant.color,
            size: variant.size,
            available: true,
          }))
        )

        // Emparejado por color::size (no por índice) para no depender del
        // orden en que Postgres devuelve el insert masivo.
        await Promise.all(
          item.variants.map((variant) => {
            const inserted = insertedVariants.find(
              (v) => v.color.toLowerCase() === variant.color.toLowerCase() && v.size === variant.size
            )
            if (!inserted) return undefined
            return setTshirtVariantStock(inserted.id, variant.stock)
          })
        )

        if (item.promotionId) {
          await applyPromotionToTshirt(item.promotionId, tshirt.id)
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
