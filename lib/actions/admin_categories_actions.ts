'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import {
  createCategory,
  updateCategory,
  updateCategorySeo,
  deleteCategory,
  setCategoryActive,
  reorderCategories,
} from '@/lib/services/categories_service'
import type { ProductType } from '@/types/database'

const VALID_PRODUCT_TYPES: ProductType[] = ['tshirt', 'cap', 'both']

function readProductType(formData: FormData): ProductType | null {
  const value = formData.get('product_type') as string | null
  return VALID_PRODUCT_TYPES.includes(value as ProductType) ? (value as ProductType) : null
}

export async function createCategoryAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''

    if (!name) return { error: 'El nombre es requerido' }

    const productType = readProductType(formData)
    if (!productType) return { error: 'Selecciona un tipo de producto' }

    await createCategory({ name, product_type: productType })

    revalidatePath('/admin/categorias')
    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return { success: 'Colección creada' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la colección') }
  }
}

export async function updateCategoryAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador de la colección' }

    const updates: {
      name?: string
      product_type?: ProductType
    } = {}

    if (formData.has('name')) {
      const name = (formData.get('name') as string).trim()
      if (!name) return { error: 'El nombre es requerido' }
      updates.name = name
    }

    if (formData.has('product_type')) {
      const productType = readProductType(formData)
      if (!productType) return { error: 'Selecciona un tipo de producto' }
      updates.product_type = productType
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

// Usada por el panel "Modificar SEO" (ver components/admin/SeoEditor.tsx).
// Separada de updateCategoryAction porque cambia slug (afecta las páginas de
// género filtradas por ?categoria=slug) y siempre debe invalidar el
// storefront, sin importar qué otro campo del form principal haya cambiado.
export async function updateCategorySeoAction(
  categoryId: string,
  input: { slug?: string; metaTitle?: string; metaDescription?: string; seoAuto: boolean }
): Promise<ActionState> {
  try {
    await requireAdmin()

    if (!input.seoAuto) {
      if (input.slug !== undefined && !input.slug.trim()) return { error: 'El slug es requerido' }
      if (input.metaTitle !== undefined && !input.metaTitle.trim()) return { error: 'El meta title es requerido' }
      if (input.metaDescription !== undefined && !input.metaDescription.trim()) {
        return { error: 'El meta description es requerido' }
      }
    }

    await updateCategorySeo(categoryId, input)

    revalidatePath('/admin/categorias')
    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return { success: 'SEO actualizado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el SEO') }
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
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la colección') }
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
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la colección') }
  }
}

// Drag & drop en /admin/categorias: sin botón "Guardar", persiste apenas se
// suelta la fila.
export async function reorderCategoriesAction(orderedIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await reorderCategories(orderedIds)

    revalidatePath('/admin/categorias')
    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al reordenar las colecciones') }
  }
}
