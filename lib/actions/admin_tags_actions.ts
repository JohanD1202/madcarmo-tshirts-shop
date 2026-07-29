'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { createTag, updateTag, deleteTag, reorderTags } from '@/lib/services/tags_service'

function revalidateTags(): void {
  revalidatePath('/admin/etiquetas')
  // El listado de tags se usa también en el form de camiseta (crear/editar).
  revalidatePath('/admin/camisetas')
  revalidateStorefront()
}

export async function createTagAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const displayOrderRaw = formData.get('display_order') as string | null
    const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)

    if (!name) return { error: 'El nombre es requerido' }
    if (!displayOrderRaw) return { error: 'El orden de visualización es requerido' }
    if (categoryIds.length === 0) return { error: 'Selecciona al menos una categoría' }

    const displayOrder = Number(displayOrderRaw)
    if (Number.isNaN(displayOrder)) return { error: 'El orden debe ser un número' }

    await createTag({ name, display_order: displayOrder, category_ids: categoryIds })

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
      slug?: string
      display_order?: number
      category_ids?: string[]
    } = {}

    if (formData.has('name')) {
      const name = (formData.get('name') as string).trim()
      if (!name) return { error: 'El nombre es requerido' }
      updates.name = name
    }

    if (formData.has('slug')) {
      const slug = (formData.get('slug') as string).trim()
      if (!slug) return { error: 'El slug es requerido' }
      updates.slug = slug
    }

    if (formData.has('display_order')) {
      const displayOrder = Number(formData.get('display_order'))
      if (Number.isNaN(displayOrder)) return { error: 'El orden debe ser un número' }
      updates.display_order = displayOrder
    }

    if (formData.has('category_ids')) {
      const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
      if (categoryIds.length === 0) return { error: 'Selecciona al menos una categoría' }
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
