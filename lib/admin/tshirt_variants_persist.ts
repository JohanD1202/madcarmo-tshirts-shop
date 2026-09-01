import type { DraftVariant } from '@/components/admin/BulkVariantsPicker'
import {
  addVariantAction,
  deleteVariantAction,
  checkTshirtVariantsDeletableAction,
} from '@/lib/actions/admin_tshirts_actions'
import { setTshirtVariantStockAction } from '@/lib/actions/admin_stock_actions'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'

// Clave de identidad de una variante: color normalizado + talla — mismo
// criterio que ya usa BulkVariantsPicker/TshirtVariantsManager para agrupar.
// Extraída acá para que TshirtForm.tsx (submit de "Guardar cambios") y el
// modal "Nueva variante" de Admin -> Stock compartan EXACTAMENTE la misma
// definición, sin duplicarla.
export function variantKey(color: string, size: string): string {
  return `${color.trim().toLowerCase()}::${size}`
}

// Diffea un borrador de variantes (editado libremente en pantalla) contra
// las variantes reales de la camiseta. Idéntico al que vivía inline en
// TshirtForm.tsx.
export function diffVariants(
  original: { id: string; color: string; size: string }[],
  draft: DraftVariant[]
): { toAdd: DraftVariant[]; toRemove: { id: string; color: string; size: string }[] } {
  const draftKeys = new Set(draft.map((v) => variantKey(v.color, v.size)))
  const originalKeys = new Set(original.map((v) => variantKey(v.color, v.size)))

  return {
    toAdd: draft.filter((v) => !originalKeys.has(variantKey(v.color, v.size))),
    toRemove: original.filter((v) => !draftKeys.has(variantKey(v.color, v.size))),
  }
}

type PersistArgs = {
  tshirtId: string
  // Variantes reales actuales de la camiseta (id + color + talla).
  originalVariants: { id: string; color: string; size: string }[]
  // on_hand actual por variant_id — solo de las variantes YA gestionadas
  // (una ausente = no gestionada). Sirve para NO re-enviar un
  // setTshirtVariantStockAction cuando el valor del borrador coincide con el
  // ya guardado.
  originalStockById: Record<string, number>
  draft: DraftVariant[]
}

// Persiste un borrador de variantes reutilizando EXACTAMENTE las mismas
// Server Actions que el submit de TshirtForm.tsx: pre-chequeo de borrado
// (checkTshirtVariantsDeletableAction), y luego add/delete/set-stock en
// paralelo (addVariantAction / deleteVariantAction / setTshirtVariantStockAction).
// No introduce ninguna lógica de servidor nueva — solo orquesta las
// existentes desde un segundo punto de entrada (el modal "Nueva variante"
// de Admin -> Stock). Devuelve el primer error encontrado, o {} si todo OK.
export async function persistTshirtVariantsDraft({
  tshirtId,
  originalVariants,
  originalStockById,
  draft,
}: PersistArgs): Promise<{ error?: string }> {
  const { toAdd, toRemove } = diffVariants(originalVariants, draft)

  for (const variant of toAdd) {
    if (parseVariantStockInput(variant.stock) === null) {
      return { error: `${variant.color} ${variant.size}: ${INVALID_STOCK_ERROR}` }
    }
  }

  const originalIdByKey = new Map(originalVariants.map((v) => [variantKey(v.color, v.size), v.id]))
  const stockUpdates: { id: string; stock: number }[] = []
  for (const variant of draft) {
    if (variant.stock === '') continue
    const id = originalIdByKey.get(variantKey(variant.color, variant.size))
    if (!id) continue // variante nueva (toAdd), ya se maneja con addVariantAction
    const stock = parseVariantStockInput(variant.stock)
    if (stock === null) {
      return { error: `${variant.color} ${variant.size}: ${INVALID_STOCK_ERROR}` }
    }
    // Sin cambio real respecto de lo ya guardado: no dispares la acción
    // (admin_set_tshirt_variant_stock es no-op sin movimiento en ese caso,
    // pero igual se ahorra el round-trip).
    if (originalStockById[id] === stock) continue
    stockUpdates.push({ id, stock })
  }

  if (toRemove.length > 0) {
    const guard = await checkTshirtVariantsDeletableAction(toRemove.map((v) => v.id))
    if (guard.error) return guard
  }

  function addOne(color: string, size: string, stock: string) {
    const formData = new FormData()
    formData.set('tshirtId', tshirtId)
    formData.set('color', color)
    formData.set('size', size)
    formData.set('stock', stock)
    return addVariantAction({}, formData)
  }

  const results = await Promise.all([
    ...toRemove.map((v) => deleteVariantAction(v.id, tshirtId)),
    ...toAdd.map((v) => addOne(v.color, v.size, v.stock)),
    ...stockUpdates.map((v) => setTshirtVariantStockAction(v.id, v.stock)),
  ])

  const failed = results.find((r) => r.error)
  return failed?.error ? { error: failed.error } : {}
}
