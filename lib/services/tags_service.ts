import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { persistDisplayOrder, getNextDisplayOrder } from '@/lib/utils/reorder'
import { getGenderId, getVisibleTshirtIdsForGender } from '@/lib/services/genders_service'
import type { Tag, TagInsert, TagUpdate, ProductType } from '@/types/database'

// product_types ya no es una columna propia: viene de tag_product_types
// (ver 20260831010000_category_tag_product_types_multi.sql, que reemplaza a
// la antigua columna tags.product_type y elimina "both") — se aplana en
// mapTagRow, mismo patrón que category_product_types en
// categories_service.ts.
const COLUMNS = 'id, name, slug, active, display_order, created_at, tag_product_types (product_type)'

type RawTagRow = Omit<Tag, 'product_types'> & {
  tag_product_types?: { product_type: ProductType }[] | null
}

function mapTagRow(row: RawTagRow): Tag {
  const { tag_product_types, ...rest } = row
  return { ...rest, product_types: (tag_product_types ?? []).map((entry) => entry.product_type) } as Tag
}

// Reemplaza por completo los tipos de producto de una etiqueta
// (delete-then-insert), mismo patrón que syncCategoryProductTypes en
// categories_service.ts.
async function syncTagProductTypes(tagId: string, productTypes: ProductType[]): Promise<void> {
  const supabase = await createClient()

  const { error: deleteError } = await supabase.from('tag_product_types').delete().eq('tag_id', tagId)
  handleError(deleteError)

  if (productTypes.length === 0) return

  const { error: insertError } = await supabase
    .from('tag_product_types')
    .insert(productTypes.map((productType) => ({ tag_id: tagId, product_type: productType })))

  handleError(insertError)
}

// Todas las etiquetas disponibles, ordenadas por display_order (controla el
// orden de aparición en el dropdown del header y en el selector de tags del
// formulario de camiseta — ver 20260729000002_tags_display_order.sql).
export async function getTags(): Promise<Tag[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tags')
    .select(COLUMNS)
    .order('display_order', { ascending: true })

  handleError(error)

  return ((data ?? []) as unknown as RawTagRow[]).map(mapTagRow)
}

export async function getTag(id: string): Promise<Tag | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tags')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle()

  handleError(error)

  return data ? mapTagRow(data as unknown as RawTagRow) : null
}

export async function countTshirtsForTag(tagId: string): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('tshirt_tags')
    .select('tshirt_id', { count: 'exact', head: true })
    .eq('tag_id', tagId)

  handleError(error)

  return count ?? 0
}

// Mismo patrón que countTshirtsForTag, sobre cap_tags (ver
// 20260828000003_cap_categories_and_tags.sql).
export async function countCapsForTag(tagId: string): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('cap_tags')
    .select('cap_id', { count: 'exact', head: true })
    .eq('tag_id', tagId)

  handleError(error)

  return count ?? 0
}

// Trae cada etiqueta junto a su cantidad de camisetas y gorras asociadas,
// para la tabla de administración. Dos consultas en total (una por tabla
// puente, sin filtrar por etiqueta), contadas en memoria con un Map — no una
// consulta de conteo por etiqueta (countTshirtsForTag/countCapsForTag, que
// siguen usándose tal cual para el caso de UNA sola etiqueta, ver
// app/admin/etiquetas/[id]/page.tsx), mismo criterio que
// categories_service.getCategoriesWithCounts.
export async function getTagsWithCounts(): Promise<Tag[]> {
  const supabase = await createClient()
  const tags = await getTags()

  const [tshirtRows, capRows] = await Promise.all([
    supabase.from('tshirt_tags').select('tag_id'),
    supabase.from('cap_tags').select('tag_id'),
  ])

  handleError(tshirtRows.error)
  handleError(capRows.error)

  const tshirtCounts = new Map<string, number>()
  for (const row of tshirtRows.data ?? []) {
    const tagId = row.tag_id as string
    tshirtCounts.set(tagId, (tshirtCounts.get(tagId) ?? 0) + 1)
  }

  const capCounts = new Map<string, number>()
  for (const row of capRows.data ?? []) {
    const tagId = row.tag_id as string
    capCounts.set(tagId, (capCounts.get(tagId) ?? 0) + 1)
  }

  return tags.map((tag) => ({ ...tag, tshirt_count: tshirtCounts.get(tag.id) ?? 0, cap_count: capCounts.get(tag.id) ?? 0 }))
}

async function tagSlugExists(slug: string, excludeId?: string): Promise<boolean> {
  const supabase = await createClient()
  let query = supabase.from('tags').select('id').eq('slug', slug).limit(1)

  if (excludeId) query = query.neq('id', excludeId)

  const { data, error } = await query

  handleError(error)

  return (data?.length ?? 0) > 0
}

export async function generateUniqueTagSlug(base: string, excludeId?: string): Promise<string> {
  return ensureUniqueSlug(slugify(base), (candidate) => tagSlugExists(candidate, excludeId))
}

// Categorías (ids) a las que pertenece estructuralmente una etiqueta, vía
// category_tags (ver 20260729000003_category_tags.sql). Usado para
// precargar el ChipMultiSelect del form de edición.
export async function getCategoryIdsForTag(tagId: string): Promise<string[]> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('category_tags').select('category_id').eq('tag_id', tagId)

  handleError(error)

  return (data ?? []).map((row) => row.category_id as string)
}

// Mapa tag_id -> category_id[] para TODA la tabla category_tags de una sola
// vez (catálogo pequeño). Usado por el filtro de /admin/camisetas para
// acotar en el cliente qué chips de etiqueta mostrar según las categorías
// seleccionadas (unión si hay varias), sin una consulta por cada toggle de
// categoría.
export async function getAllCategoryTagIds(): Promise<Record<string, string[]>> {
  const supabase = await createClient()
  const { data, error } = await supabase.from('category_tags').select('tag_id, category_id')

  handleError(error)

  const map: Record<string, string[]> = {}
  for (const row of data ?? []) {
    const tagId = row.tag_id as string
    map[tagId] = [...(map[tagId] ?? []), row.category_id as string]
  }

  return map
}

// Reemplaza por completo las categorías asignadas a una etiqueta
// (delete-then-insert), mismo patrón que syncCategories/syncGenders/syncTags
// en tshirts_datasource_impl.ts para las tablas puente de tshirt.
async function syncTagCategories(tagId: string, categoryIds: string[]): Promise<void> {
  const supabase = await createClient()

  const { error: deleteError } = await supabase.from('category_tags').delete().eq('tag_id', tagId)
  handleError(deleteError)

  if (categoryIds.length === 0) return

  const { error: insertError } = await supabase
    .from('category_tags')
    .insert(categoryIds.map((categoryId) => ({ tag_id: tagId, category_id: categoryId })))
  handleError(insertError)
}

// A diferencia de category_ids/gender_ids en tshirt (que son obligatorios a
// nivel de formulario pero no se re-validan acá), category_ids en una
// etiqueta se valida también en el servicio: una etiqueta sin categoría
// volvería a habilitar las combinaciones sin sentido que motivaron
// category_tags (ver comentario en la migración). El slug SIEMPRE se
// genera acá desde `name` (nunca desde un input del cliente, ver
// TagInsert en types/database.ts): el panel de Admin ya no expone ningún
// campo de slug editable.
// product_types validado también acá (no solo en el formulario), mismo
// criterio que category_ids: al menos 1 tipo de producto, nunca cero.
export async function createTag(input: TagInsert): Promise<Tag> {
  if (input.category_ids.length === 0) {
    throw new AppError('La etiqueta debe pertenecer al menos a una colección', 'TAG_REQUIRES_CATEGORY')
  }
  if (input.product_types.length === 0) {
    throw new AppError('Selecciona al menos un tipo de producto', 'TAG_REQUIRES_PRODUCT_TYPE')
  }

  const supabase = await createClient()
  const slug = await generateUniqueTagSlug(input.name)
  const displayOrder = await getNextDisplayOrder(supabase, 'tags')

  const { data, error } = await supabase
    .from('tags')
    .insert({ name: input.name, slug, display_order: displayOrder })
    .select('id')
    .single()

  handleError(error)

  const newId = (data as { id: string }).id
  await syncTagCategories(newId, input.category_ids)
  await syncTagProductTypes(newId, input.product_types)

  const created = await getTag(newId)
  return created as Tag
}

// El slug se regenera automáticamente cada vez que `name` cambia (nunca
// aceptado del cliente, ver createTag) — no hay forma de editarlo a mano
// desde el panel de Admin.
export async function updateTag(id: string, updates: TagUpdate): Promise<Tag> {
  if (updates.category_ids !== undefined && updates.category_ids.length === 0) {
    throw new AppError('La etiqueta debe pertenecer al menos a una colección', 'TAG_REQUIRES_CATEGORY')
  }
  if (updates.product_types !== undefined && updates.product_types.length === 0) {
    throw new AppError('Selecciona al menos un tipo de producto', 'TAG_REQUIRES_PRODUCT_TYPE')
  }

  const payload: { name?: string; slug?: string; active?: boolean } = {}

  if (updates.name !== undefined) {
    payload.name = updates.name
    payload.slug = await generateUniqueTagSlug(updates.name, id)
  }

  if (updates.active !== undefined) payload.active = updates.active

  const supabase = await createClient()

  if (Object.keys(payload).length > 0) {
    const { error } = await supabase.from('tags').update(payload).eq('id', id)
    handleError(error)
  }

  if (updates.category_ids !== undefined) {
    await syncTagCategories(id, updates.category_ids)
  }

  if (updates.product_types !== undefined) {
    await syncTagProductTypes(id, updates.product_types)
  }

  const updated = await getTag(id)
  return updated as Tag
}

export async function setTagActive(id: string, active: boolean): Promise<Tag> {
  return updateTag(id, { active })
}

// Borrado físico permitido aunque tenga camisetas asociadas: tshirt_tags.tag_id
// tiene ON DELETE CASCADE (ver 20260729000001_tshirt_tags.sql), así que
// eliminar la etiqueta ya elimina únicamente las filas de tshirt_tags sin
// tocar las camisetas. category_tags.tag_id tiene el mismo ON DELETE CASCADE.
export async function deleteTag(id: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('tags').delete().eq('id', id)

  handleError(error)
}

// Reordenamiento drag & drop desde /admin/etiquetas: reasigna display_order
// = 1..N según el orden recibido (ver lib/utils/reorder.ts sobre por qué
// necesita dos fases dado el UNIQUE(display_order) de esta tabla).
export async function reorderTags(orderedIds: string[]): Promise<void> {
  const supabase = await createClient()
  await persistDisplayOrder(supabase, 'tags', orderedIds)
}

// Etiquetas agrupadas por categoría, restringidas a camisetas visibles del
// género `genderSlug`. Batched para TODAS las categorías del género en una
// sola llamada (3 queries en paralelo, ninguna por categoría) — usado tanto
// por el dropdown del header (categoría -> sus tags, para cada género) como
// por el filtro de tienda (unión de todos los valores del Map = tags con
// producto visible en ese género, ver header_nav_service.ts / páginas de
// género).
//
// Una etiqueta solo aparece bajo una categoría si se cumplen DOS
// condiciones a la vez:
//   1. Pertenece estructuralmente a esa categoría vía category_tags (evita
//      combinaciones sin sentido, ej. "Rock" bajo "Weed Urbano" — ver
//      20260729000003_category_tags.sql).
//   2. Existe al menos una camiseta visible del género con esa categoría Y
//      esa etiqueta asignadas (evita enlaces "muertos" hacia un filtro sin
//      resultados, mismo criterio que ya aplicaba esta función antes de
//      category_tags).
// Cacheada por request: el layout raíz (header nav, ver header_nav_service.ts)
// y la página del género (storefront_filters_service.getGenderFilterData) la
// llaman con el mismo genderSlug dentro del mismo request — sin cache(),
// cada llamada repite las 3 consultas en paralelo otra vez. Siempre
// construye un Map nuevo, así que compartir el resultado cacheado entre
// llamadores es seguro (nadie lo muta in-place).
export const getTagsByCategoryForGender = cache(async (genderSlug: string): Promise<Map<string, Tag[]>> => {
  const genderId = await getGenderId(genderSlug)
  const visibleIds = await getVisibleTshirtIdsForGender(genderId)
  if (visibleIds.length === 0) return new Map()

  const supabase = await createClient()

  const [categoryResult, tagResult, categoryTagsResult] = await Promise.all([
    supabase.from('tshirt_categories').select('tshirt_id, category_id').in('tshirt_id', visibleIds),
    supabase.from('tshirt_tags').select('tshirt_id, tags(*)').in('tshirt_id', visibleIds),
    supabase.from('category_tags').select('category_id, tag_id'),
  ])

  handleError(categoryResult.error)
  handleError(tagResult.error)
  handleError(categoryTagsResult.error)

  const categoryRows = (categoryResult.data ?? []) as unknown as { tshirt_id: string; category_id: string }[]
  const tagRows = (tagResult.data ?? []) as unknown as { tshirt_id: string; tags: Tag }[]
  const categoryTagRows = (categoryTagsResult.data ?? []) as unknown as { category_id: string; tag_id: string }[]

  const allowedTagIdsByCategory = new Map<string, Set<string>>()
  for (const row of categoryTagRows) {
    const set = allowedTagIdsByCategory.get(row.category_id) ?? new Set<string>()
    set.add(row.tag_id)
    allowedTagIdsByCategory.set(row.category_id, set)
  }

  // Solo etiquetas activas se muestran en la tienda pública (ver
  // 20260828000001_tags_product_type_and_active.sql) — una etiqueta
  // desactivada desaparece de los filtros sin borrarse ni desasociarse.
  const tagsByTshirt = new Map<string, Tag[]>()
  for (const row of tagRows) {
    if (!row.tags.active) continue
    tagsByTshirt.set(row.tshirt_id, [...(tagsByTshirt.get(row.tshirt_id) ?? []), row.tags])
  }

  const tagsByCategory = new Map<string, Map<string, Tag>>()
  for (const row of categoryRows) {
    const tshirtTags = tagsByTshirt.get(row.tshirt_id)
    if (!tshirtTags || tshirtTags.length === 0) continue

    const allowedTagIds = allowedTagIdsByCategory.get(row.category_id)
    if (!allowedTagIds || allowedTagIds.size === 0) continue

    const bucket = tagsByCategory.get(row.category_id) ?? new Map<string, Tag>()
    for (const tag of tshirtTags) {
      if (allowedTagIds.has(tag.id)) bucket.set(tag.id, tag)
    }
    tagsByCategory.set(row.category_id, bucket)
  }

  const result = new Map<string, Tag[]>()
  for (const [categoryId, tagMap] of tagsByCategory) {
    if (tagMap.size === 0) continue
    result.set(categoryId, Array.from(tagMap.values()).sort((a, b) => a.display_order - b.display_order))
  }

  return result
})

// Etiquetas con al menos una camiseta visible en el género `genderSlug`, sin
// importar la categoría — unión de todos los valores de
// getTagsByCategoryForGender (toda camiseta tiene >= 1 categoría, así que la
// unión equivale exactamente a "tags con producto visible en este género").
// Usado por el filtro de tienda (chips de tag junto a los de categoría).
export async function getTagsForGender(genderSlug: string): Promise<Tag[]> {
  const tagsByCategory = await getTagsByCategoryForGender(genderSlug)

  const uniqueTags = new Map<string, Tag>()
  for (const tags of tagsByCategory.values()) {
    for (const tag of tags) uniqueTags.set(tag.id, tag)
  }

  return Array.from(uniqueTags.values()).sort((a, b) => a.display_order - b.display_order)
}
