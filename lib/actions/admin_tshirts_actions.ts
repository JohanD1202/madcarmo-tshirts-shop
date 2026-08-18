'use server'

import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { requireAdmin } from '@/lib/auth/require_admin'
import { deleteStorageObjectByUrl } from '@/lib/storage/tshirt_images'
import { SIZE_ORDER } from '@/lib/constants/size_order'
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
  reorderTshirtsSubset,
  moveTshirtToPosition,
} from '@/lib/services/tshirts_service'

// Compartido por addVariantAction (usado tanto por el flujo de creación
// básica como por TshirtVariantsManager en edición) para no duplicar el
// criterio de "mismo color y talla" en dos sitios.
function isDuplicateVariant(existing: { color: string; size: string }[], color: string, size: string): boolean {
  return existing.some((variant) => variant.color.trim().toLowerCase() === color.toLowerCase() && variant.size === size)
}

// Colores preseleccionados al crear una camiseta nueva — no es el catálogo
// completo (ver KNOWN_COLORS en lib/constants/color_map.ts, que sigue
// intacto y es lo que ofrece el selector de variantes para agregar más
// colores después). Vive acá porque es un detalle de esta acción, no un
// valor de catálogo reutilizable en otro lugar.
const DEFAULT_TSHIRT_CREATE_COLORS = ['negro', 'blanco', 'crema']

// Creación mínima: nombre/descripción/precio/categorías/géneros/etiquetas +
// imagen principal + la matriz de variantes por defecto
// (DEFAULT_TSHIRT_CREATE_COLORS × SIZE_ORDER). Imágenes adicionales, ajustes
// de variantes y promociones se gestionan después, en /admin/camisetas/{id}
// — que ahora usa exactamente los mismos componentes (TshirtImagesManager,
// TshirtVariantsManager, TshirtPromotionsPanel) que antes solo existían en
// edición, así que no hace falta duplicar esa lógica aquí ni pedirla en el
// mismo formulario. El admin puede agregar/quitar colores y tallas
// libremente ahí, sin ninguna restricción nueva.
export async function createTshirtAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  let tshirtId: string
  // Preserva el listado (filtros + página) de donde vino "Nueva camiseta",
  // para poder volver ahí después de terminar de editar la recién creada.
  // Declarado fuera del try: redirect() debe llamarse después de que el
  // catch cierra (lanza internamente y no debe ser atrapado por él).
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
    const secondaryImageUrl = (formData.get('secondary_image_url') as string | null) || ''
    from = sanitizeReturnTo(formData.get('from') as string | null)

    if (!name) return { error: 'El nombre es requerido' }

    const price = Number(priceRaw)
    if (!priceRaw || Number.isNaN(price) || price <= 0) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }

    if (categoryIds.length === 0) return { error: 'Selecciona al menos una colección' }
    if (genderIds.length === 0) return { error: 'Selecciona al menos un género' }
    if (!id) return { error: 'Falta el identificador de la camiseta' }
    if (!imageUrl) return { error: 'La imagen principal es requerida' }
    if (!secondaryImageUrl) return { error: 'La imagen secundaria es requerida' }

    const tshirt = await createTshirt({
      id, name, description, price,
      category_ids: categoryIds, gender_ids: genderIds, tag_ids: tagIds,
    })
    tshirtId = tshirt.id

    await addTshirtImage(tshirt.id, imageUrl, 0)
    await addTshirtImage(tshirt.id, secondaryImageUrl, 1)

    const allVariants = DEFAULT_TSHIRT_CREATE_COLORS.flatMap((color) =>
      SIZE_ORDER.map((size) => ({ tshirt_id: tshirt.id, color, size, available: true }))
    )
    await addTshirtVariants(allVariants)

    revalidatePath('/admin/camisetas')
    revalidateStorefront()
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la camiseta') }
  }

  // `created=1`: le indica a la página de edición que muestre el banner de
  // confirmación con la referencia recién generada por la base de datos
  // (ver EditarCamisetaPage) — la Server Function nunca la genera ni la
  // conoce de antemano, solo la lee de vuelta en `tshirt.reference` tras el
  // INSERT (ver createTshirt en tshirts_service.ts).
  redirect(`/admin/camisetas/${tshirtId}?from=${encodeURIComponent(from)}&created=1`)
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
      if (categoryIds.length === 0) return { error: 'Selecciona al menos una colección' }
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

// Drag & drop en /admin/camisetas (con o sin filtros/búsqueda activos, ver
// AdminCamisetasPage/TshirtList): sin botón "Guardar", persiste apenas se
// suelta la fila — mismo patrón que reorderCategoriesAction/reorderTagsAction.
export async function reorderTshirtsSubsetAction(orderedIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await reorderTshirtsSubset(orderedIds)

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

// Toggle rápido de "Visible/Invisible" en el listado (/admin/camisetas, ver
// TshirtVisibilityToggle) y en la acción masiva "Volverlas Invisibles/
// Visibles" (ver BulkTshirtActionsBar, que llama esta misma acción una vez
// por camiseta seleccionada — Promise.all, mismo patrón que ya usa
// handleDelete ahí para eliminar en lote). Reutiliza el mismo campo
// `is_visible` que ya gobierna la visibilidad pública (ver
// getPublicTshirtsPage en tshirts_service.ts) y el checkbox "Visible" del
// CRUD individual (TshirtForm) — un solo estado, sin duplicar lógica.
export async function toggleTshirtVisibilityAction(id: string, isVisible: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await updateTshirt(id, { is_visible: isVisible })

    revalidatePath('/admin/camisetas')
    revalidatePath(`/admin/camisetas/${id}`)
    revalidateStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el estado de la camiseta') }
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
