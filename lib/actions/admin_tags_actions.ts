'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { createTag, updateTag, deleteTag, reorderTags, setTagActive } from '@/lib/services/tags_service'
import type { ProductType } from '@/types/database'

const VALID_PRODUCT_TYPES: ProductType[] = ['tshirt', 'cap', 'combo']

// Selección múltiple (ver 20260831010000_category_tag_product_types_multi.sql,
// que elimina "both"): cualquier subconjunto no vacío de VALID_PRODUCT_TYPES.
function readProductTypes(formData: FormData): ProductType[] {
  return formData
    .getAll('product_types')
    .map(String)
    .filter((value): value is ProductType => VALID_PRODUCT_TYPES.includes(value as ProductType))
}

function revalidateTags(): void {
  revalidatePath('/admin/etiquetas')
  // El listado de tags se usa también en el form de camiseta/gorra (crear/editar).
  revalidatePath('/admin/camisetas')
  revalidatePath('/admin/gorras')
  revalidateStorefront()
}

export async function createTagAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)

    if (!name) return { error: 'El nombre es requerido' }

    const productTypes = readProductTypes(formData)
    if (productTypes.length === 0) return { error: 'Selecciona al menos un tipo de producto' }

    if (categoryIds.length === 0) return { error: 'Selecciona al menos una colección' }

    await createTag({ name, product_types: productTypes, category_ids: categoryIds })

    revalidateTags()

    return { success: 'Etiqueta creada' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la etiqueta') }
  }
}

export async function updateTagAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador de la etiqueta' }

    const updates: {
      name?: string
      product_types?: ProductType[]
      category_ids?: string[]
    } = {}

    if (formData.has('name')) {
      const name = (formData.get('name') as string).trim()
      if (!name) return { error: 'El nombre es requerido' }
      updates.name = name
    }

    // product_types nunca puede quedar en cero, así que un formData.has()
    // simple alcanza para distinguir "se tocó" de "sin cambios" — mismo
    // criterio que category_ids.
    if (formData.has('product_types')) {
      const productTypes = readProductTypes(formData)
      if (productTypes.length === 0) return { error: 'Selecciona al menos un tipo de producto' }
      updates.product_types = productTypes
    }

    if (formData.has('category_ids')) {
      const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
      if (categoryIds.length === 0) return { error: 'Selecciona al menos una colección' }
      updates.category_ids = categoryIds
    }

    if (Object.keys(updates).length === 0) {
      return { success: 'No hay cambios para guardar' }
    }

    await updateTag(id, updates)

    revalidateTags()

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

// Mismo contrato que toggleCategoryActiveAction: click inmediato, sin
// confirmación, no borra la etiqueta.
export async function toggleTagActiveAction(id: string, active: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setTagActive(id, active)

    revalidateTags()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la etiqueta') }
  }
}

export async function deleteTagAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteTag(id)

    revalidateTags()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la etiqueta') }
  }
}

// Drag & drop en /admin/etiquetas: sin botón "Guardar", persiste apenas se
// suelta la fila.
export async function reorderTagsAction(orderedIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await reorderTags(orderedIds)

    revalidateTags()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al reordenar las etiquetas') }
  }
}
