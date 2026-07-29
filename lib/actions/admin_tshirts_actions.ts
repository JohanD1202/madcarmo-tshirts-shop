'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/require_admin'
import { deleteStorageObjectByUrl } from '@/lib/storage/tshirt_images'
import { SIZE_ORDER } from '@/lib/constants/size_order'
import { KNOWN_COLORS } from '@/lib/constants/color_map'
import { type ActionState, errorMessage } from './action_state'
import { revalidateStorefront } from '@/lib/cache/storefront_revalidate'
import { sanitizeReturnTo } from '@/lib/utils/return_to'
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
  reorderTshirtsPage,
  moveTshirtToPosition,
} from '@/lib/services/tshirts_service'
import { applyPromotionToTshirt } from '@/lib/services/promotions_service'
import type { Size } from '@/types/database'

// Compartido por addVariantAction y createTshirtAction (variantes extra al
// crear) para no duplicar el criterio de "mismo color y talla" en dos sitios.
function isDuplicateVariant(existing: { color: string; size: string }[], color: string, size: string): boolean {
  return existing.some((variant) => variant.color.trim().toLowerCase() === color.toLowerCase() && variant.size === size)
}

export async function createTshirtAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  // Preserva el listado (filtros + página) de donde vino "Nueva camiseta",
  // para volver ahí una vez creada — ya no queda nada pendiente por agregar
  // en otra pantalla (imágenes extra, variantes extra y promociones se
  // resuelven en esta misma acción). Declarado fuera del try: redirect()
  // debe llamarse después de que el catch cierra (lanza internamente y no
  // debe ser atrapado por él).
  let from = '/admin/camisetas'

  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const description = (formData.get('description') as string | null)?.trim() ?? ''
    const priceRaw = formData.get('price') as string | null
    const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
    const genderIds = formData.getAll('gender_ids').map(String).filter(Boolean)
    const tagIds = formData.getAll('tag_ids').map(String).filter(Boolean)
    const id = (formData.get('tshirt_id') as string | null) || ''
    const imageUrl = (formData.get('image_url') as string | null) || ''
    // Imágenes adicionales, variantes extra (fuera de la matriz por defecto)
    // y promociones: todas opcionales, ya subidas/elegidas en el mismo
    // formulario de creación (ver TshirtForm.tsx, sección "opcional" de cada
    // una) — se persisten aquí, en la misma operación, en vez de requerir
    // una segunda pantalla.
    const extraImageUrls = formData.getAll('extra_image_urls').map(String).filter(Boolean)
    const variantColors = formData.getAll('variant_colors').map(String)
    const variantSizes = formData.getAll('variant_sizes').map(String)
    const promotionIds = formData.getAll('promotion_ids').map(String).filter(Boolean)
    from = sanitizeReturnTo(formData.get('from') as string | null)

    if (!name) return { error: 'El nombre es requerido' }

    const price = Number(priceRaw)
    if (!priceRaw || Number.isNaN(price) || price <= 0) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }

    if (categoryIds.length === 0) return { error: 'Selecciona al menos una categoría' }
    if (genderIds.length === 0) return { error: 'Selecciona al menos un género' }
    if (!id) return { error: 'Falta el identificador de la camiseta' }
    if (!imageUrl) return { error: 'La imagen principal es requerida' }

    const tshirt = await createTshirt({
      id, name, description, price,
      category_ids: categoryIds, gender_ids: genderIds, tag_ids: tagIds,
    })

    await addTshirtImage(tshirt.id, imageUrl, 0)

    for (const [index, url] of extraImageUrls.entries()) {
      await addTshirtImage(tshirt.id, url, index + 1)
    }

    const defaultVariants = KNOWN_COLORS.flatMap((color) =>
      SIZE_ORDER.map((size) => ({ tshirt_id: tshirt.id, color, size, available: true }))
    )
    await addTshirtVariants(defaultVariants)

    // Variantes extra elegidas en el form de creación: mismo criterio de
    // duplicado que addVariantAction (isDuplicateVariant), comparadas contra
    // la matriz por defecto ya insertada y entre sí.
    const extraVariants: { tshirt_id: string; color: string; size: Size; available: true }[] = []
    variantColors.forEach((color, index) => {
      const size = variantSizes[index]
      if (!color || !size || !SIZE_ORDER.includes(size as Size)) return
      if (isDuplicateVariant(defaultVariants, color, size)) return
      if (isDuplicateVariant(extraVariants, color, size)) return
      extraVariants.push({ tshirt_id: tshirt.id, color, size: size as Size, available: true })
    })
    if (extraVariants.length > 0) await addTshirtVariants(extraVariants)

    await Promise.all(promotionIds.map((promotionId) => applyPromotionToTshirt(promotionId, tshirt.id)))

    revalidatePath('/admin/camisetas')
    revalidatePath('/admin')
    revalidateStorefront()
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la camiseta') }
  }

  redirect(from)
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
      category_ids?: string[]
      gender_ids?: string[]
      tag_ids?: string[]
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

    if (formData.has('category_ids')) {
      const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
      if (categoryIds.length === 0) return { error: 'Selecciona al menos una categoría' }
      updates.category_ids = categoryIds
    }

    if (formData.has('gender_ids')) {
      const genderIds = formData.getAll('gender_ids').map(String).filter(Boolean)
      if (genderIds.length === 0) return { error: 'Selecciona al menos un género' }
      updates.gender_ids = genderIds
    }

    // tag_ids no usa formData.has('tag_ids') como gate (a diferencia de
    // category_ids/gender_ids): tags puede vaciarse por completo, y en ese
    // caso no se appendea ningún id — el sentinel 'tag_ids_touched' es lo
    // único que distingue "se quitaron todas las etiquetas" de "sin cambios".
    if (formData.has('tag_ids_touched')) {
      updates.tag_ids = formData.getAll('tag_ids').map(String).filter(Boolean)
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

// Drag & drop en /admin/camisetas (solo disponible sin filtros activos, ver
// AdminCamisetasPage): sin botón "Guardar", persiste apenas se suelta la
// fila — mismo patrón que reorderCategoriesAction/reorderTagsAction.
export async function reorderTshirtsPageAction(orderedIds: string[], pageOffset: number): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await reorderTshirtsPage(orderedIds, pageOffset)

    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al reordenar las camisetas') }
  }
}

// Botón "Mover...": reubica una camiseta a una posición 1..N del catálogo
// completo sin depender de arrastrar a través de la paginación.
export async function moveTshirtToPositionAction(tshirtId: string, position: number): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!Number.isFinite(position) || position < 1) {
      return { error: 'La posición debe ser un número mayor o igual a 1' }
    }

    await moveTshirtToPosition(tshirtId, position)

    revalidatePath('/admin/camisetas')
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al mover la camiseta') }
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

    if (isDuplicateVariant(tshirt.tshirt_variants, color, size)) {
      return { error: 'Ya existe una variante con ese color y talla' }
    }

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
