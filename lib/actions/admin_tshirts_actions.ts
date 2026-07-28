'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/require_admin'
import { deleteStorageObjectByUrl } from '@/lib/storage/tshirt_images'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS } from '@/lib/constants/color_map'
import { isGender } from '@/lib/constants/gender'
import type { Gender } from '@/types/database'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import {
  getTshirt,
  createTshirt,
  updateTshirt,
  updateTshirtSeo,
  deleteTshirt,
  addTshirtImage,
  deleteTshirtImage,
  setMainTshirtImage,
  addTshirtVariant,
  addTshirtVariants,
  updateTshirtVariant,
  deleteTshirtVariant,
} from '@/lib/services/tshirts_service'

export async function createTshirtAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  let tshirtId: string

  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const description = (formData.get('description') as string | null)?.trim() ?? ''
    const priceRaw = formData.get('price') as string | null
    const categoryId = (formData.get('category_id') as string | null) || ''
    const id = (formData.get('tshirt_id') as string | null) || ''
    const imageUrl = (formData.get('image_url') as string | null) || ''
    const genderRaw = (formData.get('gender') as string | null) || ''

    if (!name) return { error: 'El nombre es requerido' }

    const price = Number(priceRaw)
    if (!priceRaw || Number.isNaN(price) || price <= 0) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }

    if (!categoryId) return { error: 'La categoría es requerida' }
    if (!id) return { error: 'Falta el identificador de la camiseta' }
    if (!imageUrl) return { error: 'La imagen principal es requerida' }
    if (!isGender(genderRaw)) return { error: 'Selecciona un género válido' }

    const tshirt = await createTshirt({ id, name, description, price, category_id: categoryId, gender: genderRaw })
    tshirtId = tshirt.id

    await addTshirtImage(tshirt.id, imageUrl, 0)

    const allVariants = KNOWN_COLORS.flatMap((color) =>
      SIZE_ORDER.map((size) => ({ tshirt_id: tshirt.id, color, size, available: true }))
    )
    await addTshirtVariants(allVariants)

    revalidatePath('/admin/camisetas')
    revalidateStorefront()
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la camiseta') }
  }

  redirect(`/admin/camisetas/${tshirtId}`)
}

export async function updateTshirtAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador de la camiseta' }

    const updates: {
      name?: string
      description?: string
      price?: number
      category_id?: string
      gender?: Gender
      is_visible?: boolean
    } = {}

    if (formData.has('name')) {
      const name = (formData.get('name') as string).trim()
      if (!name) return { error: 'El nombre es requerido' }
      updates.name = name
    }

    if (formData.has('description')) {
      updates.description = (formData.get('description') as string).trim()
    }

    if (formData.has('price')) {
      const price = Number(formData.get('price'))
      if (Number.isNaN(price) || price <= 0) return { error: 'El precio debe ser un número mayor a 0' }
      updates.price = price
    }

    if (formData.has('category_id')) {
      const categoryId = (formData.get('category_id') as string) || ''
      if (!categoryId) return { error: 'La categoría es requerida' }
      updates.category_id = categoryId
    }

    if (formData.has('gender')) {
      const gender = (formData.get('gender') as string) || ''
      if (!isGender(gender)) return { error: 'Selecciona un género válido' }
      updates.gender = gender
    }

    if (formData.has('is_visible')) {
      updates.is_visible = (formData.get('is_visible') as string) === 'true'
    }

    if (Object.keys(updates).length === 0) {
      return { success: 'No hay cambios para guardar' }
    }

    await updateTshirt(id, updates)

    revalidatePath('/admin/camisetas')
    revalidatePath(`/admin/camisetas/${id}`)
    revalidateStorefront()

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

// Usada por el panel "Modificar SEO" (ver components/admin/SeoEditor.tsx).
// Separada de updateTshirtAction porque cambia slug (afecta la URL pública
// /producto/[slug]) y siempre debe invalidar el storefront, sin importar
// qué otro campo del form principal haya cambiado en paralelo.
export async function updateTshirtSeoAction(
  tshirtId: string,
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

    await updateTshirtSeo(tshirtId, input)

    revalidatePath('/admin/camisetas')
    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidateStorefront()

    return { success: 'SEO actualizado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el SEO') }
  }
}

export async function deleteTshirtAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    const tshirt = await getTshirt(id)
    if (!tshirt) return { error: 'La camiseta ya no existe' }

    await Promise.all(tshirt.tshirt_variants.map((variant) => deleteTshirtVariant(variant.id)))
    await Promise.all(tshirt.image.map((image) => deleteTshirtImage(image.id)))
    await Promise.all(tshirt.image.map((image) => deleteStorageObjectByUrl(image.url)))
    await deleteTshirt(id)

    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la camiseta') }
  }
}

export async function addTshirtImageAction(tshirtId: string, imageUrl: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!imageUrl) return { error: 'Falta la imagen a agregar' }

    const tshirt = await getTshirt(tshirtId)
    if (!tshirt) return { error: 'La camiseta ya no existe' }

    await addTshirtImage(tshirtId, imageUrl, tshirt.image.length)

    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al subir la imagen') }
  }
}

export async function deleteTshirtImageAction(
  imageId: string,
  imageUrl: string,
  tshirtId: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteTshirtImage(imageId)
    await deleteStorageObjectByUrl(imageUrl)

    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la imagen') }
  }
}

export async function setMainImageAction(tshirtId: string, imageId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setMainTshirtImage(tshirtId, imageId)

    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la imagen principal') }
  }
}

export async function addVariantAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const tshirtId = formData.get('tshirtId') as string | null
    const color = (formData.get('color') as string | null)?.trim() ?? ''
    const size = formData.get('size') as string | null

    if (!tshirtId) return { error: 'Falta el identificador de la camiseta' }
    if (!color) return { error: 'El color es requerido' }
    if (!size || !SIZE_ORDER.includes(size as (typeof SIZE_ORDER)[number])) {
      return { error: 'Selecciona una talla válida' }
    }

    const tshirt = await getTshirt(tshirtId)
    if (!tshirt) return { error: 'La camiseta ya no existe' }

    const isDuplicate = tshirt.tshirt_variants.some(
      (variant) => variant.color.trim().toLowerCase() === color.toLowerCase() && variant.size === size
    )
    if (isDuplicate) return { error: 'Ya existe una variante con ese color y talla' }

    await addTshirtVariant({ tshirt_id: tshirtId, color, size: size as (typeof SIZE_ORDER)[number], available: true })

    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidateStorefront()

    return { success: 'Variante agregada' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al agregar la variante') }
  }
}

export async function toggleVariantAvailabilityAction(
  variantId: string,
  tshirtId: string,
  available: boolean
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await updateTshirtVariant(variantId, available)

    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la variante') }
  }
}

export async function deleteVariantAction(variantId: string, tshirtId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteTshirtVariant(variantId)

    revalidatePath(`/admin/camisetas/${tshirtId}`)
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la variante') }
  }
}
