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

const VALID_PRODUCT_TYPES: ProductType[] = ['tshirt', 'cap', 'combo']

// Selección múltiple (ver 20260831010000_category_tag_product_types_multi.sql,
// que elimina "both"): cualquier subconjunto no vacío de VALID_PRODUCT_TYPES.
function readProductTypes(formData: FormData): ProductType[] {
  return formData
    .getAll('product_types')
    .map(String)
    .filter((value): value is ProductType => VALID_PRODUCT_TYPES.includes(value as ProductType))
}

export async function createCategoryAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''

    if (!name) return { error: 'El nombre es requerido' }

    const productTypes = readProductTypes(formData)
    if (productTypes.length === 0) return { error: 'Selecciona al menos un tipo de producto' }

    await createCategory({ name, product_types: productTypes })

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
      product_types?: ProductType[]
    } = {}

    if (formData.has('name')) {
      const name = (formData.get('name') as string).trim()
      if (!name) return { error: 'El nombre es requerido' }
      updates.name = name
    }

    // A diferencia de tag_ids (que sí puede vaciarse legítimamente),
    // product_types nunca puede quedar en cero — un simple formData.has()
    // alcanza para distinguir "se tocó" de "sin cambios" (mismo criterio
    // que category_ids), sin necesitar un sentinel aparte.
    if (formData.has('product_types')) {
      const productTypes = readProductTypes(formData)
      if (productTypes.length === 0) return { error: 'Selecciona al menos un tipo de producto' }
      updates.product_types = productTypes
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
