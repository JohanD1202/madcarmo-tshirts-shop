'use server'

import { revalidatePath } from 'next/cache'
import { requireAdmin } from '@/lib/auth/require_admin'
import { deleteStorageObjectByUrl } from '@/lib/storage/tshirt_images'
import { type ActionState, errorMessage } from './action_state'
import {
  getCombo,
  createCombo,
  updateCombo,
  updateComboSeo,
  deleteCombo,
  addComboImage,
  deleteComboImage,
  setMainComboImage,
  reorderCombosSubset,
  moveComboToPosition,
  getCombosContainingTshirt,
  getCombosContainingCap,
} from '@/lib/services/combos_service'
import { applyPromotionToCombo } from '@/lib/services/promotions_service'
import { getTshirtByReference, getTshirtVariantColors } from '@/lib/services/tshirts_service'
import { getTshirtVariantInventory, getCapVariantInventory, type TshirtVariantInventoryRow } from '@/lib/services/stock_service'
import { getCapByReference } from '@/lib/services/caps_service'
import type { ComboTshirtItemInput, ComboCapItemInput, Size } from '@/types/database'
import { SIZE_ORDER } from '@/lib/constants/size_order'

const MAX_ITEMS_PER_PRODUCT_TYPE = 5

// Mismo criterio que revalidateCapsStorefront (Gorras): invalida el panel
// de Admin y el listado público /combos (ver app/combos/page.tsx) tras
// cualquier cambio que pueda afectar lo que se ve ahí — nombre, precio,
// imagen principal, visibilidad, colección/etiqueta/género, orden.
function revalidateCombosAdmin(): void {
  revalidatePath('/admin/combos')
  revalidatePath('/admin')
  revalidatePath('/combos')
}

// Los productos incluidos viajan como JSON dentro de un campo de FormData
// (no hay forma nativa de enviar un array de objetos {id, quantity} en un
// <form>) — mismo criterio pragmático que ya usa el resto del proyecto para
// "borradores" complejos (ver lib/admin/bulk_*_draft_storage.ts, aunque ahí
// es localStorage en vez de FormData). Cualquier JSON inválido o con forma
// incorrecta se descarta en vez de lanzar, para que el error se reporte como
// validación de negocio ("selecciona al menos un producto") y no como un 500.
function parseItemsJson(raw: string | null): { id: string; quantity: number }[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed.filter(
      (item): item is { id: string; quantity: number } =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as { id?: unknown }).id === 'string' &&
        ((item as { id: string }).id.length > 0) &&
        typeof (item as { quantity?: unknown }).quantity === 'number' &&
        Number.isInteger((item as { quantity: number }).quantity) &&
        (item as { quantity: number }).quantity > 0
    )
  } catch {
    return []
  }
}

function isSize(value: string): value is Size {
  return (SIZE_ORDER as readonly string[]).includes(value)
}

// Mismo criterio que parseItemsJson (JSON inválido o con forma incorrecta se
// descarta en vez de lanzar), con un campo adicional: `color`, string no
// vacío o null explícito (ver ComboTshirtItem.color) — cualquier otra forma
// (undefined, número, string vacío) se normaliza a null, nunca se descarta
// el item completo por eso: la ausencia de color se resuelve como error de
// validación de negocio más abajo (validateTshirtItemColors), no como un
// item malformado.
function parseTshirtItemsJson(raw: string | null): { id: string; quantity: number; color: string | null }[] {
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(
        (item): item is { id: string; quantity: number; color?: unknown } =>
          typeof item === 'object' &&
          item !== null &&
          typeof (item as { id?: unknown }).id === 'string' &&
          ((item as { id: string }).id.length > 0) &&
          typeof (item as { quantity?: unknown }).quantity === 'number' &&
          Number.isInteger((item as { quantity: number }).quantity) &&
          (item as { quantity: number }).quantity > 0
      )
      .map((item) => ({
        id: item.id,
        quantity: item.quantity,
        color: typeof item.color === 'string' && item.color.trim().length > 0 ? item.color.trim() : null,
      }))
  } catch {
    return []
  }
}

// Refuerzo de servidor de la regla de negocio "cada camiseta del combo fija
// un único color real de esa camiseta" — no se confía únicamente en el
// selector de ComboProductsPicker.tsx: si llega un color inexistente/vacío
// desde una petición manipulada, se rechaza acá con un mensaje de
// validación legible. enforce_combo_tshirt_item_color (trigger SQL, ver
// 20260913000000_combo_tshirt_items_color.sql) queda como red de seguridad
// final ante cualquier otro camino de escritura, pero esta función es la que
// evita que ese trigger crudo sea lo único que detiene un payload inválido.
async function validateTshirtItemColors(items: { id: string; quantity: number; color: string | null }[]): Promise<string | null> {
  for (const item of items) {
    if (!item.color) return 'Selecciona un color para cada camiseta incluida en el combo'

    const validColors = await getTshirtVariantColors(item.id)
    if (!validColors.includes(item.color)) {
      return 'Uno de los colores seleccionados ya no es válido para esa camiseta'
    }
  }
  return null
}

// Refuerzo de servidor de la regla "Tallas del Combo = intersección de las
// tallas que EXISTEN de verdad (con o sin stock) para cada camiseta+color
// incluida" — ComboProductsPicker.tsx ya restringe esto en vivo (deshabilita/
// tacha cualquier talla que no exista para todas las camisetas), pero un
// payload manipulado podría enviar una talla inexistente para alguna de
// ellas, o ninguna talla en común. Se asume que `items` ya pasó
// validateTshirtItemColors (el color de cada item es real) — acá solo se
// comprueba la talla contra el inventario real (existencia de fila en
// tshirt_variants, ver getTshirtVariantInventory) de ese color puntual.
async function validateComboSizesAgainstInventory(
  items: { id: string; color: string | null }[],
  sizes: Size[]
): Promise<string | null> {
  if (items.length === 0) return null

  const sizeSets = await Promise.all(
    items.map(async (item) => {
      const inventory = await getTshirtVariantInventory(item.id)
      return new Set(inventory.filter((row) => row.color === item.color).map((row) => row.size))
    })
  )

  const commonSizes = sizeSets.slice(1).reduce((acc, set) => new Set([...acc].filter((size) => set.has(size))), sizeSets[0])

  if (commonSizes.size === 0) {
    return 'No existe ninguna talla en común entre las camisetas incluidas en el combo'
  }

  const invalidSize = sizes.find((size) => !commonSizes.has(size))
  if (invalidSize) {
    return `La talla ${invalidSize} no existe para alguna de las camisetas incluidas en el combo`
  }

  return null
}

// Refuerzo de servidor de los límites que ComboProductsPicker ya aplica en
// vivo (máximo 5 por tipo, sin referencias duplicadas dentro del mismo
// combo — ver useReferenceSlots.ts) — el cliente resuelve referencia→id y
// solo envía ids ya validados, pero nada impide una petición directa a la
// Server Action con un payload manipulado, así que el límite y la ausencia
// de duplicados se vuelven a comprobar acá. A diferencia de una versión
// anterior de este picker, repetir una referencia ya NO se interpreta como
// cantidad > 1: bloquea el guardado (ver mensaje "ya está aplicada a este
// combo" en ComboProductsPicker), así que cada item que llega acá debe
// tener un id único.
function validateItems(
  items: { id: string; quantity: number }[],
  label: 'camisetas' | 'gorras'
): string | null {
  if (items.length > MAX_ITEMS_PER_PRODUCT_TYPE) {
    return `Máximo ${MAX_ITEMS_PER_PRODUCT_TYPE} ${label} por combo`
  }
  if (new Set(items.map((item) => item.id)).size !== items.length) {
    return `Hay referencias de ${label} repetidas en el combo`
  }
  return null
}

// Resuelve una referencia (MDC-0001 / MDCG-0001) contra el producto real —
// usado por el picker de "Camisetas/Gorras incluidas" de ComboForm
// (ComboProductsPicker) para validar en vivo lo que el admin escribe, sin
// exponer el catálogo completo (ver punto 2 de la tarea: "eliminar el
// comportamiento de mostrar todas las camisetas y gorras disponibles").
// Reutiliza getTshirtByReference/getCapByReference (mismo mecanismo
// case-insensitive: normalizan a mayúsculas y comparan con `.eq()` contra
// la referencia oficial ya almacenada) — cero lógica de búsqueda nueva acá,
// solo el punto de entrada autenticado desde el cliente. null tanto para
// "no existe" como para cualquier referencia vacía/inválida: el picker no
// necesita distinguir el motivo, solo si encontró el producto o no.
//
// `excludeComboId` es el combo que se está editando (undefined al crear) —
// se excluye de `belongsToCombos` porque "ya está en ESTE combo" es un caso
// aparte (duplicado dentro del mismo combo, detectado client-side en
// useReferenceSlots comparando ids entre slots), no información de "ya
// pertenece a otro combo". Una misma camiseta/gorra puede pertenecer a
// varios combos a la vez (ver tarea): belongsToCombos es solo informativo,
// nunca bloquea el guardado.
export async function resolveProductReferenceAction(
  reference: string,
  productType: 'tshirt' | 'cap',
  excludeComboId?: string
): Promise<{
  id: string
  name: string
  reference: string
  belongsToCombos: { name: string; reference: string }[]
  // Colores reales de esta camiseta (derivados de `inventory`) — el picker
  // los usa para el selector de color de "Camisetas incluidas" (ver
  // ComboProductsPicker.tsx). Siempre [] para gorras: una gorra tiene un
  // único color fijo a nivel de producto (Cap.color), sin la ambigüedad que
  // sí tiene una camiseta (varios colores, cada uno con su propio stock por
  // talla) — ver informe de auditoría "Inventario dinámico de Combos".
  colors: string[]
  // Inventario real (talla + color + disponible) de esta camiseta — ver
  // getTshirtVariantInventory. Siempre [] para gorras. Usado por
  // ComboProductsPicker.tsx para mostrar "Inventario disponible" del color
  // elegido y para calcular la intersección de "Tallas del Combo" (ver
  // tarea "Inventario para combos").
  inventory: TshirtVariantInventoryRow[]
  // Color fijo de la gorra (cap.color) — siempre string para 'cap', siempre
  // null para 'tshirt' (una camiseta puede tener varios colores, ver
  // `colors`/`inventory`). Puramente informativo (ver punto 8 de la tarea):
  // ComboProductsPicker.tsx lo muestra de solo lectura, nunca se envía como
  // input editable.
  capColor: string | null
  // Si es true, el producto está marcado como "Bajo Pedido" y NO puede
  // agregarse a un Combo (ver 20261001000000_combo_no_made_to_order_items.sql
  // + la validación en combos_service.ts). useReferenceSlots lo traduce a un
  // status 'made_to_order' que bloquea el slot con un mensaje amigable.
  madeToOrder: boolean
} | null> {
  await requireAdmin()

  if (!reference.trim()) return null

  if (productType === 'tshirt') {
    const product = await getTshirtByReference(reference)
    if (!product) return null

    // Bajo Pedido: se corta acá sin resolver combos/inventario — el slot
    // queda bloqueado, no hay nada más que mostrar.
    if (product.made_to_order) {
      return { id: product.id, name: product.name, reference: product.reference, belongsToCombos: [], colors: [], inventory: [], capColor: null, madeToOrder: true }
    }

    const belongsToCombos = await getCombosContainingTshirt(product.id, excludeComboId)
    const inventory = await getTshirtVariantInventory(product.id)
    const colors = Array.from(new Set(inventory.map((row) => row.color)))

    return { id: product.id, name: product.name, reference: product.reference, belongsToCombos, colors, inventory, capColor: null, madeToOrder: false }
  }

  const product = await getCapByReference(reference)
  if (!product) return null

  if (product.made_to_order) {
    return { id: product.id, name: product.name, reference: product.reference, belongsToCombos: [], colors: [], inventory: [], capColor: product.color, madeToOrder: true }
  }

  const belongsToCombos = await getCombosContainingCap(product.id, excludeComboId)
  // Inventario real de la única variante de esta gorra — usado por
  // ComboProductsPicker.tsx (vía useReferenceSlots) para calcular "Combos
  // disponibles" (ver lib/combos/combo_draft_availability.ts), igual que ya
  // hace con `inventory` para camisetas.
  const inventory = await getCapVariantInventory(product.id)

  return { id: product.id, name: product.name, reference: product.reference, belongsToCombos, colors: [], inventory, capColor: product.color, madeToOrder: false }
}

// Colores reales de una camiseta ya resuelta — usado por ComboProductsPicker
// (vía useReferenceSlots) para poblar el selector de color de un item YA
// existente al editar un Combo (initialTshirtItems), sin tener que volver a
// pasar por resolveProductReferenceAction (que también recalcularía
// belongsToCombos, información que acá no hace falta refrescar: el item ya
// está confirmado como parte de este Combo).
export async function getTshirtVariantColorsAction(tshirtId: string): Promise<string[]> {
  await requireAdmin()

  return getTshirtVariantColors(tshirtId)
}

// Inventario real (talla + color + disponible) de una camiseta ya resuelta —
// mismo propósito que getTshirtVariantColorsAction (poblar un item YA
// existente al editar un Combo, sin volver a pasar por
// resolveProductReferenceAction), pero trayendo también el detalle de
// talla+stock por color que ComboProductsPicker.tsx necesita para mostrar
// "Inventario disponible" y calcular la intersección de "Tallas del Combo"
// (ver tarea "Inventario para combos").
export async function getTshirtVariantInventoryAction(tshirtId: string): Promise<TshirtVariantInventoryRow[]> {
  await requireAdmin()

  return getTshirtVariantInventory(tshirtId)
}

// Copia exacta de getTshirtVariantInventoryAction para gorras — mismo
// propósito (poblar un item YA existente al editar un Combo, sin volver a
// pasar por resolveProductReferenceAction), usado por useReferenceSlots.ts
// para gorras igual que ya hace para camisetas.
export async function getCapVariantInventoryAction(capId: string): Promise<TshirtVariantInventoryRow[]> {
  await requireAdmin()

  return getCapVariantInventory(capId)
}

// Creación de una sola pantalla: nombre/descripción/precio/género/
// colección(+etiquetas opcionales)/talla/productos incluidos/visibilidad +
// imágenes (principal, secundaria y adicionales) + promoción + SEO, todo en
// un único submit (ver ComboForm.tsx, mode="create") — mismo patrón que
// createTshirtAction/createCapAction (ver admin_tshirts_actions.ts/
// admin_caps_actions.ts). combo_id se genera en el cliente (ver
// ComboForm.tsx) para poder subir las imágenes a Storage antes de crear la
// fila, igual que tshirtId/capId. A diferencia de una versión anterior, ya
// NO redirige a /admin/combos/{id} (Editar) al terminar — vuelve al listado
// (ver ComboForm.tsx, que hace router.push(returnTo) al recibir éxito acá).
export async function createComboAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const description = (formData.get('description') as string | null)?.trim() ?? ''
    const priceRaw = formData.get('price') as string | null
    const genderId = (formData.get('gender_id') as string | null) || ''
    const sizesRaw = formData.getAll('sizes').map(String)
    const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
    const tagIds = formData.getAll('tag_ids').map(String).filter(Boolean)
    const tshirtItemsRaw = parseTshirtItemsJson(formData.get('tshirt_items') as string | null)
    const capItemsRaw = parseItemsJson(formData.get('cap_items') as string | null)
    const id = (formData.get('combo_id') as string | null) || ''
    const imageUrl = (formData.get('image_url') as string | null) || ''
    const secondaryImageUrl = (formData.get('secondary_image_url') as string | null) || ''
    const extraImageUrls = formData.getAll('extra_image_urls').map(String).filter(Boolean)
    const isVisible = formData.has('is_visible') ? formData.get('is_visible') === 'true' : true
    const seoAuto = formData.has('seo_auto') ? formData.get('seo_auto') === 'true' : true
    const promotionId = (formData.get('promotion_id') as string | null) || ''

    if (!name) return { error: 'El nombre es requerido' }

    const price = Number(priceRaw)
    if (!priceRaw || Number.isNaN(price) || price <= 0) {
      return { error: 'El precio debe ser un número mayor a 0' }
    }

    if (!genderId) return { error: 'Selecciona un género' }
    if (categoryIds.length === 0) return { error: 'Selecciona una colección' }

    if (tshirtItemsRaw.length === 0 && capItemsRaw.length === 0) {
      return { error: 'Selecciona al menos una camiseta o gorra para el combo' }
    }

    const tshirtItemsError = validateItems(tshirtItemsRaw, 'camisetas')
    if (tshirtItemsError) return { error: tshirtItemsError }
    const capItemsError = validateItems(capItemsRaw, 'gorras')
    if (capItemsError) return { error: capItemsError }

    const colorError = await validateTshirtItemColors(tshirtItemsRaw)
    if (colorError) return { error: colorError }

    const tshirtItems: ComboTshirtItemInput[] = tshirtItemsRaw.map((item) => ({ tshirt_id: item.id, quantity: item.quantity, color: item.color }))
    const capItems: ComboCapItemInput[] = capItemsRaw.map((item) => ({ cap_id: item.id, quantity: item.quantity }))

    // Las tallas solo tienen sentido (y son obligatorias, al menos una) si
    // el combo incluye camisetas — ver comentario de combo.sizes en
    // types/database.ts.
    let sizes: Size[] = []
    if (tshirtItems.length > 0) {
      sizes = sizesRaw.filter(isSize)
      if (sizes.length === 0) return { error: 'Selecciona al menos una talla para las camisetas del combo' }

      const sizeError = await validateComboSizesAgainstInventory(tshirtItemsRaw, sizes)
      if (sizeError) return { error: sizeError }
    }

    if (!id) return { error: 'Falta el identificador del combo' }
    if (!imageUrl) return { error: 'La imagen principal es requerida' }
    if (!secondaryImageUrl) return { error: 'La imagen secundaria es requerida' }

    if (!seoAuto) {
      const slug = (formData.get('slug') as string | null)?.trim() ?? ''
      const metaTitle = (formData.get('meta_title') as string | null)?.trim() ?? ''
      const metaDescription = (formData.get('meta_description') as string | null)?.trim() ?? ''
      if (!slug) return { error: 'El slug es requerido' }
      if (!metaTitle) return { error: 'El meta title es requerido' }
      if (!metaDescription) return { error: 'El meta description es requerido' }
    }

    const combo = await createCombo({
      id,
      name,
      description,
      price,
      gender_id: genderId,
      sizes,
      category_ids: categoryIds,
      tag_ids: tagIds,
      tshirt_items: tshirtItems,
      cap_items: capItems,
    })

    await addComboImage(combo.id, imageUrl, 0)
    await addComboImage(combo.id, secondaryImageUrl, 1)
    let sequence = 2
    for (const url of extraImageUrls) {
      await addComboImage(combo.id, url, sequence)
      sequence += 1
    }

    if (!isVisible) {
      await updateCombo(combo.id, { is_visible: false })
    }

    if (!seoAuto) {
      await updateComboSeo(combo.id, {
        slug: (formData.get('slug') as string).trim(),
        metaTitle: (formData.get('meta_title') as string).trim(),
        metaDescription: (formData.get('meta_description') as string).trim(),
        seoAuto: false,
      })
    }

    if (promotionId) {
      await applyPromotionToCombo(promotionId, combo.id)
    }

    revalidateCombosAdmin()

    return { success: `Combo creado correctamente (${combo.reference})` }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al crear el combo') }
  }
}

export async function updateComboAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    await requireAdmin()

    const id = formData.get('id') as string | null
    if (!id) return { error: 'Falta el identificador del combo' }

    const updates: {
      name?: string
      description?: string
      price?: number
      gender_id?: string
      sizes?: Size[]
      category_ids?: string[]
      tag_ids?: string[]
      tshirt_items?: ComboTshirtItemInput[]
      cap_items?: ComboCapItemInput[]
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

    if (formData.has('gender_id')) {
      const genderId = formData.get('gender_id') as string
      if (!genderId) return { error: 'Selecciona un género' }
      updates.gender_id = genderId
    }

    if (formData.has('category_ids')) {
      const categoryIds = formData.getAll('category_ids').map(String).filter(Boolean)
      if (categoryIds.length === 0) return { error: 'Selecciona una colección' }
      updates.category_ids = categoryIds
    }

    // Mismo criterio que admin_caps_actions.ts: tag_ids puede vaciarse por
    // completo, y en ese caso no se appendea ningún id — el sentinel
    // 'tag_ids_touched' es lo único que distingue "se quitaron todas las
    // etiquetas" de "sin cambios".
    if (formData.has('tag_ids_touched')) {
      updates.tag_ids = formData.getAll('tag_ids').map(String).filter(Boolean)
    }

    // Los productos incluidos y la talla se editan siempre juntos (ver
    // ComboProductsPicker en ComboForm.tsx) — el sentinel 'items_touched'
    // distingue "se guardó la sección de productos" (aunque haya quedado
    // igual) de "no se tocó".
    if (formData.has('items_touched')) {
      const tshirtItemsRaw = parseTshirtItemsJson(formData.get('tshirt_items') as string | null)
      const capItemsRaw = parseItemsJson(formData.get('cap_items') as string | null)

      if (tshirtItemsRaw.length === 0 && capItemsRaw.length === 0) {
        return { error: 'Selecciona al menos una camiseta o gorra para el combo' }
      }

      const tshirtItemsError = validateItems(tshirtItemsRaw, 'camisetas')
      if (tshirtItemsError) return { error: tshirtItemsError }
      const capItemsError = validateItems(capItemsRaw, 'gorras')
      if (capItemsError) return { error: capItemsError }

      const colorError = await validateTshirtItemColors(tshirtItemsRaw)
      if (colorError) return { error: colorError }

      const sizesRaw = formData.getAll('sizes').map(String)
      let sizes: Size[] = []
      if (tshirtItemsRaw.length > 0) {
        sizes = sizesRaw.filter(isSize)
        if (sizes.length === 0) return { error: 'Selecciona al menos una talla para las camisetas del combo' }

        const sizeError = await validateComboSizesAgainstInventory(tshirtItemsRaw, sizes)
        if (sizeError) return { error: sizeError }
      }

      updates.tshirt_items = tshirtItemsRaw.map((item) => ({ tshirt_id: item.id, quantity: item.quantity, color: item.color }))
      updates.cap_items = capItemsRaw.map((item) => ({ cap_id: item.id, quantity: item.quantity }))
      updates.sizes = sizes
    }

    if (formData.has('is_visible')) {
      updates.is_visible = (formData.get('is_visible') as string) === 'true'
    }

    if (Object.keys(updates).length === 0) {
      return { success: 'No hay cambios para guardar' }
    }

    await updateCombo(id, updates)

    revalidateCombosAdmin()
    revalidatePath(`/admin/combos/${id}`)

    return { success: 'Cambios guardados' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar los cambios') }
  }
}

export async function updateComboSeoAction(
  comboId: string,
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

    await updateComboSeo(comboId, input)

    revalidateCombosAdmin()
    revalidatePath(`/admin/combos/${comboId}`)

    return { success: 'SEO actualizado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el SEO') }
  }
}

export async function toggleComboVisibilityAction(id: string, isVisible: boolean): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await updateCombo(id, { is_visible: isVisible })

    revalidateCombosAdmin()
    revalidatePath(`/admin/combos/${id}`)

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar el estado del combo') }
  }
}

export async function reorderCombosSubsetAction(orderedIds: string[]): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await reorderCombosSubset(orderedIds)

    revalidateCombosAdmin()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al reordenar los combos') }
  }
}

export async function moveComboToPositionAction(comboId: string, position: number): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!Number.isFinite(position) || position < 1) {
      return { error: 'La posición debe ser un número mayor o igual a 1' }
    }

    await moveComboToPosition(comboId, position)

    revalidateCombosAdmin()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al mover el combo') }
  }
}

// Sin borrado manual de combo_images/combo_categories/combo_tags/
// combo_tshirt_items/combo_cap_items en base de datos antes del DELETE: ON
// DELETE CASCADE hacia combo se encarga (ver comentario en
// combos_datasource_impl.ts). Los objetos de Storage sí se limpian a mano,
// igual que camisetas/gorras.
export async function deleteComboAction(id: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    const combo = await getCombo(id)
    if (!combo) return { error: 'El combo ya no existe' }

    await Promise.all(combo.combo_images.map((image) => deleteStorageObjectByUrl(image.url)))
    await deleteCombo(id)

    revalidateCombosAdmin()

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar el combo') }
  }
}

export async function addComboImageAction(comboId: string, imageUrl: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    if (!imageUrl) return { error: 'Falta la imagen a agregar' }

    const combo = await getCombo(comboId)
    if (!combo) return { error: 'El combo ya no existe' }

    await addComboImage(comboId, imageUrl, combo.combo_images.length)

    revalidatePath(`/admin/combos/${comboId}`)

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al subir la imagen') }
  }
}

export async function deleteComboImageAction(
  imageId: string,
  imageUrl: string,
  comboId: string
): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await deleteComboImage(imageId)
    await deleteStorageObjectByUrl(imageUrl)

    revalidatePath(`/admin/combos/${comboId}`)

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al eliminar la imagen') }
  }
}

export async function setMainComboImageAction(comboId: string, imageId: string): Promise<{ error?: string }> {
  try {
    await requireAdmin()

    await setMainComboImage(comboId, imageId)

    revalidatePath(`/admin/combos/${comboId}`)

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al actualizar la imagen principal') }
  }
}
