'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import {
  createCategory,
  updateCategory,
  deleteCategory,
  setCategoryActive,
} from '@/lib/services/categories_service'

export async function createCategoryAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const slug = (formData.get('slug') as string | null)?.trim() ?? ''
    const metaTitle = (formData.get('meta_title') as string | null)?.trim() ?? ''
    const metaDescription = (formData.get('meta_description') as string | null)?.trim() ?? ''
    const displayOrderRaw = formData.get('display_order') as string | null

    if (!name) return { error: 'El nombre es requerido' }

    const displayOrder = displayOrderRaw ? Number(displayOrderRaw) : undefined
    if (displayOrder !== undefined && Number.isNaN(displayOrder)) {
      return { error: 'El orden debe ser un número' }
    }

    await createCategory({
      name,
      slug: slug || undefined,
      meta_title: metaTitle || null,
      meta_description: metaDescription || null,
      display_order: displayOrder,
    })

    revalidatePath('/admin/categorias')
    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return { success: 'Categoría creada' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la categoría') }
  }
}

export async function updateCategoryAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador de la categoría' }

    const updates: {
      name?: string
      slug?: string
      meta_title?: string | null
      meta_description?: string | null
      display_order?: number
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

    if (formData.has('meta_title')) {
      updates.meta_title = (formData.get('meta_title') as string).trim() || null
    }

    if (formData.has('meta_description')) {
      updates.meta_description = (formData.get('meta_description') as string).trim() || null
    }

    if (formData.has('display_order')) {
      const displayOrder = Number(formData.get('display_order'))
      if (Number.isNaN(displayOrder)) return { error: 'El orden debe ser un número' }
      updates.display_order = displayOrder
    }

    if (Object.keys(updates).length === 0) {
      return { success: 'No hay cambios para guardar' }
    }

    await updateCategory(id, updates)

    revalidatePath('/admin/categorias')
    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

export async function toggleCategoryActiveAction(id: string, active: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setCategoryActive(id, active)

    revalidatePath('/admin/categorias')
    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la categoría') }
  }
}

export async function deleteCategoryAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteCategory(id)

    revalidatePath('/admin/categorias')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la categoría') }
  }
}
