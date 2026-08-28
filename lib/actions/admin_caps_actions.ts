'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { deleteStorageObjectByUrl } from '@/lib/storage/tshirt_images'
import { type ActionState, errorMessage } from './action_state'
import { setCapVariantStock } from '@/lib/services/stock_service'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'
import {
  getCap,
  createCap,
  updateCap,
  updateCapSeo,
  deleteCap,
  addCapImage,
  deleteCapImage,
  setMainCapImage,
  reorderCapsSubset,
  moveCapToPosition,
  assertCapDeletable,
} from '@/lib/services/caps_service'

// Mismo criterio de invalidación que revalidateStorefront (tshirts): Gorras
// hoy solo tiene una ruta pública (/gorras, sin sub-rutas por género todavía,
// ver app/gorras/page.tsx) así que no amerita un helper propio en
// lib/cache/ — si en el futuro Gorras suma más rutas públicas, se extrae ahí.
function revalidateCapsStorefront(): void {
  revalidatePath('/gorras')
}

// Creación de una sola pantalla: nombre/descripción/precio/género/color/
// colección(+etiquetas opcionales)/visibilidad + imágenes (principal,
// secundaria y adicionales) + SEO, todo en un único submit (ver
// CapForm.tsx, mode="create") — mismo criterio que createTshirtAction (ver
// admin_tshirts_actions.ts), sin matriz de variantes (Gorras solo tiene la
// talla universal 'U', creada automáticamente por createCap, ver
// caps_service.ts) ni promociones (Gorras no participa del sistema de
// promociones en este alcance). A diferencia de una versión anterior, ya NO
// redirige a /admin/gorras/{id} (Editar) al terminar — vuelve al listado
// (ver CapForm.tsx, que hace router.push(returnTo) al recibir éxito acá).
export async function createCapAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const description = (formData.get('description') as string | null)?.trim() ?? ''
    const priceRaw = formData.get('price') as string | null
    const genderId = (formData.get('gender_id') as string | null) || ''
    const color = (formData.get('color') as string | null)?.trim() ?? ''
    const colorHex = (formData.get('color_hex') as string | null) || ''
    const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
    const tagIds = formData.getAll('tag_ids').map(String).filter(Boolean)
    const id = (formData.get('cap_id') as string | null) || ''
    const imageUrl = (formData.get('image_url') as string | null) || ''
    const secondaryImageUrl = (formData.get('secondary_image_url') as string | null) || ''
    const extraImageUrls = formData.getAll('extra_image_urls').map(String).filter(Boolean)
    const isVisible = formData.has('is_visible') ? formData.get('is_visible') === 'true' : true
    const madeToOrder = formData.has('made_to_order') ? formData.get('made_to_order') === 'true' : false
    const seoAuto = formData.has('seo_auto') ? formData.get('seo_auto') === 'true' : true

    const stockRaw = (formData.get('stock') as string | null) ?? ''

    if (!name) return { error: 'El nombre es requerido' }

    const price = Number(priceRaw)
    if (!priceRaw || Number.isNaN(price) || price <= 0) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }

    if (!genderId) return { error: 'Selecciona un género' }
    if (!color || !colorHex) return { error: 'Selecciona un color' }
    if (categoryIds.length === 0) return { error: 'Selecciona una colección' }
    if (!id) return { error: 'Falta el identificador de la gorra' }
    if (!imageUrl) return { error: 'La imagen principal es requerida' }
    if (!secondaryImageUrl) return { error: 'La imagen secundaria es requerida' }

    // Una gorra solo tiene una variante (talla única 'U') — el inventario es
    // siempre obligatorio, validado acá antes de crear nada.
    const stock = parseVariantStockInput(stockRaw)
    if (stock === null) return { error: INVALID_STOCK_ERROR }

    if (!seoAuto) {
      const slug = (formData.get('slug') as string | null)?.trim() ?? ''
      const metaTitle = (formData.get('meta_title') as string | null)?.trim() ?? ''
      const metaDescription = (formData.get('meta_description') as string | null)?.trim() ?? ''
      if (!slug) return { error: 'El slug es requerido' }
      if (!metaTitle) return { error: 'El meta title es requerido' }
      if (!metaDescription) return { error: 'El meta description es requerido' }
    }

    const cap = await createCap({
      id,
      name,
      description,
      price,
      gender_id: genderId,
      color,
      color_hex: colorHex,
      category_ids: categoryIds,
      tag_ids: tagIds,
      made_to_order: madeToOrder,
    })

    await setCapVariantStock(cap.variant.id, stock)

    await addCapImage(cap.id, imageUrl, 0)
    await addCapImage(cap.id, secondaryImageUrl, 1)
    let sequence = 2
    for (const url of extraImageUrls) {
      await addCapImage(cap.id, url, sequence)
      sequence += 1
    }

    if (!isVisible) {
      await updateCap(cap.id, { is_visible: false })
    }

    if (!seoAuto) {
      await updateCapSeo(cap.id, {
        slug: (formData.get('slug') as string).trim(),
        metaTitle: (formData.get('meta_title') as string).trim(),
        metaDescription: (formData.get('meta_description') as string).trim(),
        seoAuto: false,
      })
    }

    revalidatePath('/admin/gorras')
    revalidateCapsStorefront()

    return { success: `Gorra creada correctamente (${cap.reference})` }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear la gorra') }
  }
}

export async function updateCapAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador de la gorra' }

    const updates: {
      name?: string
      description?: string
      price?: number
      gender_id?: string
      color?: string
      color_hex?: string
      category_ids?: string[]
      tag_ids?: string[]
      is_visible?: boolean
      made_to_order?: boolean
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

    if (formData.has('gender_id')) {
      const genderId = formData.get('gender_id') as string
      if (!genderId) return { error: 'Selecciona un género' }
      updates.gender_id = genderId
    }

    if (formData.has('color') || formData.has('color_hex')) {
      const color = (formData.get('color') as string | null)?.trim() ?? ''
      const colorHex = (formData.get('color_hex') as string | null) || ''
      if (!color || !colorHex) return { error: 'Selecciona un color' }
      updates.color = color
      updates.color_hex = colorHex
    }

    if (formData.has('category_ids')) {
      const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
      if (categoryIds.length === 0) return { error: 'Selecciona una colección' }
      updates.category_ids = categoryIds
    }

    // Mismo criterio que admin_tshirts_actions.ts: tag_ids puede vaciarse por
    // completo, y en ese caso no se appendea ningún id — el sentinel
    // 'tag_ids_touched' es lo único que distingue "se quitaron todas las
    // etiquetas" de "sin cambios" (formData.has('tag_ids') sería false en
    // ambos casos).
    if (formData.has('tag_ids_touched')) {
      updates.tag_ids = formData.getAll('tag_ids').map(String).filter(Boolean)
    }

    if (formData.has('is_visible')) {
      updates.is_visible = (formData.get('is_visible') as string) === 'true'
    }

    if (formData.has('made_to_order')) {
      updates.made_to_order = (formData.get('made_to_order') as string) === 'true'
    }

    // Una gorra solo tiene una variante — el inventario siempre viaja en el
    // submit (CapForm lo envía en ambos modos, ver stock en CapForm.tsx) y
    // siempre es obligatorio, a diferencia del resto de campos de esta
    // action (que solo se validan/aplican si `formData.has(...)`). Por eso
    // ya no hay un "sin cambios" que salte esta acción entera: cada submit
    // siempre confirma/actualiza el inventario, aunque el resto de los
    // campos no haya cambiado — admin_set_cap_variant_stock es un no-op
    // real (sin movimiento registrado) si el valor es el mismo de antes.
    const stockRaw = (formData.get('stock') as string | null) ?? ''
    const stock = parseVariantStockInput(stockRaw)
    if (stock === null) return { error: INVALID_STOCK_ERROR }

    const cap = await getCap(id)
    if (!cap) return { error: 'La gorra ya no existe' }

    if (Object.keys(updates).length > 0) await updateCap(id, updates)
    await setCapVariantStock(cap.cap_variants[0].id, stock)

    revalidatePath('/admin/gorras')
    revalidatePath(`/admin/gorras/${id}`)
    revalidateCapsStorefront()

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

// Usada por el panel "Modificar SEO" (ver components/admin/SeoManageButton.tsx).
export async function updateCapSeoAction(
  capId: string,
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

    await updateCapSeo(capId, input)

    revalidatePath('/admin/gorras')
    revalidatePath(`/admin/gorras/${capId}`)
    revalidateCapsStorefront()

    return { success: 'SEO actualizado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el SEO') }
  }
}

// Toggle rápido de "Activo/Inactivo" en el listado y en la acción masiva
// "Volverlas Invisibles/Visibles" — mismo patrón que
// toggleTshirtVisibilityAction (ver admin_tshirts_actions.ts).
export async function toggleCapVisibilityAction(id: string, isVisible: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await updateCap(id, { is_visible: isVisible })

    revalidatePath('/admin/gorras')
    revalidatePath(`/admin/gorras/${id}`)
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el estado de la gorra') }
  }
}

// "Cambiar Variante" de Admin -> Stock -> Actualizar Stock (gorras): una
// gorra tiene una única variante (talla 'U' fija) y su único eje editable es
// el color (columna cap.color/cap.color_hex, ver 20260828000002_cap_color.sql).
// Wrapper enfocado sobre el MISMO servicio updateCap que usa updateCapAction
// —sin lógica nueva ni de inventario—, análogo a toggleCapVisibilityAction.
// Revalida también /admin/stock porque desde ahí se dispara.
export async function changeCapColorAction(
  id: string,
  color: string,
  colorHex: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    const trimmedColor = color.trim()
    if (!trimmedColor || !colorHex) return { error: 'Selecciona un color' }

    await updateCap(id, { color: trimmedColor, color_hex: colorHex })

    revalidatePath('/admin/stock')
    revalidatePath('/admin/gorras')
    revalidatePath(`/admin/gorras/${id}`)
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al cambiar la variante de la gorra') }
  }
}

// Drag & drop en /admin/gorras — mismo patrón que reorderTshirtsSubsetAction.
export async function reorderCapsSubsetAction(orderedIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await reorderCapsSubset(orderedIds)

    revalidatePath('/admin/gorras')
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al reordenar las gorras') }
  }
}

// Botón "Mover..." — mismo patrón que moveTshirtToPositionAction.
export async function moveCapToPositionAction(capId: string, position: number): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!Number.isFinite(position) || position < 1) {
      return { error: 'La posición debe ser un número mayor o igual a 1' }
    }

    await moveCapToPosition(capId, position)

    revalidatePath('/admin/gorras')
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al mover la gorra') }
  }
}

// Sin borrado manual de variantes/imágenes en base de datos antes del
// DELETE: cap_images/cap_variants tienen ON DELETE CASCADE hacia cap (ver
// 20260827000000_caps_product_type.sql) — a diferencia de deleteTshirtAction,
// que sí debe borrarlas a mano porque tshirt_variants/image son tablas drift
// sin cascade confirmado. Los objetos de Storage sí se limpian a mano, igual
// que camisetas (el cascade de la base no toca Storage).
export async function deleteCapAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    const cap = await getCap(id)
    if (!cap) return { error: 'La gorra ya no existe' }

    // Validación preventiva ANTES de tocar nada: si esta gorra pertenece a
    // algún Combo (combo_cap_items.cap_id, ON DELETE RESTRICT) o si su
    // variante ya forma parte de un pedido (order_items.cap_variant_id, que
    // bloquearía el cascade cap -> cap_variants), se aborta acá con un
    // mensaje amigable en vez de dejar que el DELETE reviente con un error
    // crudo de Postgres a mitad de camino.
    await assertCapDeletable(id)

    await Promise.all(cap.cap_images.map((image) => deleteStorageObjectByUrl(image.url)))
    await deleteCap(id)

    revalidatePath('/admin/gorras')
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la gorra') }
  }
}

export async function addCapImageAction(capId: string, imageUrl: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!imageUrl) return { error: 'Falta la imagen a agregar' }

    const cap = await getCap(capId)
    if (!cap) return { error: 'La gorra ya no existe' }

    await addCapImage(capId, imageUrl, cap.cap_images.length)

    revalidatePath(`/admin/gorras/${capId}`)
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al subir la imagen') }
  }
}

export async function deleteCapImageAction(
  imageId: string,
  imageUrl: string,
  capId: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteCapImage(imageId)
    await deleteStorageObjectByUrl(imageUrl)

    revalidatePath(`/admin/gorras/${capId}`)
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la imagen') }
  }
}

export async function setMainCapImageAction(capId: string, imageId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setMainCapImage(capId, imageId)

    revalidatePath(`/admin/gorras/${capId}`)
    revalidateCapsStorefront()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la imagen principal') }
  }
}
