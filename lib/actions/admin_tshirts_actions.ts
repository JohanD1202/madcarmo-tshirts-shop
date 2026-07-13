'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/require_admin'
import { AppError } from '@/lib/errors/app_error'
import { uploadTshirtImage, deleteStorageObjectByUrl } from '@/lib/storage/tshirt_images'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS } from '@/lib/constants/color_map'
import {
  getTshirt,
  createTshirt,
  updateTshirt,
  deleteTshirt,
  addTshirtImage,
  deleteTshirtImage,
  setMainTshirtImage,
  addTshirtVariant,
  addTshirtVariants,
  updateTshirtVariant,
  deleteTshirtVariant,
} from '@/lib/services/tshirts_service'

export type ActionState = {
  error?: string
  success?: string
}

function errorMessage(err: unknown, fallback: string): string {
  return err instanceof AppError ? err.message : fallback
}

export async function createTshirtAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  let tshirtId: string

  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const description = (formData.get('description') as string | null)?.trim() ?? ''
    const priceRaw = formData.get('price') as string | null
    const categoryId = (formData.get('category_id') as string | null) || ''
    const imageFile = formData.get('image') as File | null

    if (!name) return { error: 'El nombre es requerido' }

    const price = Number(priceRaw)
    if (!priceRaw || Number.isNaN(price) || price <= 0) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }

    if (!categoryId) return { error: 'La categoría es requerida' }
    if (!imageFile || imageFile.size === 0) return { error: 'La imagen principal es requerida' }

    const tshirt = await createTshirt({ name, description, price, category_id: categoryId })
    tshirtId = tshirt.id

    const url = await uploadTshirtImage(tshirt.id, imageFile)
    await addTshirtImage(tshirt.id, url, 0)

    const allVariants = KNOWN_COLORS.flatMap((color) =>
      SIZE_ORDER.map((size) => ({ tshirt_id: tshirt.id, color, size, available: true }))
    )
    await addTshirtVariants(allVariants)

    revalidatePath('/admin/camisetas')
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

    const updates: { name?: string; description?: string; price?: number; category_id?: string } = {}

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

    if (Object.keys(updates).length === 0) {
      return { success: 'No hay cambios para guardar' }
    }

    await updateTshirt(id, updates)

    revalidatePath('/admin/camisetas')
    revalidatePath(`/admin/camisetas/${id}`)

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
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

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la camiseta') }
  }
}

export async function addTshirtImageAction(tshirtId: string, formData: FormData): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    const file = formData.get('file') as File | null
    if (!file || file.size === 0) return { error: 'Selecciona un archivo' }

    const tshirt = await getTshirt(tshirtId)
    if (!tshirt) return { error: 'La camiseta ya no existe' }

    const url = await uploadTshirtImage(tshirtId, file)
    await addTshirtImage(tshirtId, url, tshirt.image.length)

    revalidatePath(`/admin/camisetas/${tshirtId}`)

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

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la variante') }
  }
}
