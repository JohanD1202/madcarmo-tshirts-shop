import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { getGenderId, getVisibleTshirtIdsForGender } from '@/lib/services/genders_service'
import type { Tag, TagInsert, TagUpdate } from '@/types/database'

const COLUMNS = 'id, name, slug, display_order, created_at'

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

  return data ?? []
}

export async function getTag(id: string): Promise<Tag | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tags')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle()

  handleError(error)

  return data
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

// Trae cada etiqueta junto a su cantidad de camisetas asociadas, para la
// tabla de administración (mismo patrón que getCategoriesWithCounts).
export async function getTagsWithCounts(): Promise<Tag[]> {
  const tags = await getTags()

  const counts = await Promise.all(tags.map((tag) => countTshirtsForTag(tag.id)))

  return tags.map((tag, index) => ({ ...tag, tshirt_count: counts[index] }))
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

async function tagDisplayOrderExists(displayOrder: number, excludeId?: string): Promise<boolean> {
  const supabase = await createClient()
  let query = supabase.from('tags').select('id').eq('display_order', displayOrder).limit(1)

  if (excludeId) query = query.neq('id', excludeId)

  const { data, error } = await query

  handleError(error)

  return (data?.length ?? 0) > 0
}

export async function createTag(input: TagInsert): Promise<Tag> {
  const orderTaken = await tagDisplayOrderExists(input.display_order)
  if (orderTaken) {
    throw new AppError(
      `Ya existe una etiqueta con el orden ${input.display_order}. Elige otro número.`,
      'TAG_DISPLAY_ORDER_TAKEN'
    )
  }

  const supabase = await createClient()
  const slug = await generateUniqueTagSlug(input.name)

  const { data, error } = await supabase
    .from('tags')
    .insert({ name: input.name, slug, display_order: input.display_order })
    .select(COLUMNS)
    .single()

  handleError(error)

  return data as Tag
}

// Nombre y slug se pueden editar de forma independiente: si `slug` viene
// explícito se usa tal cual (normalizado), y solo si no viene pero `name`
// cambió se regenera el slug a partir del nuevo nombre.
export async function updateTag(id: string, updates: TagUpdate): Promise<Tag> {
  const payload: TagUpdate = {}

  if (updates.display_order !== undefined) {
    const taken = await tagDisplayOrderExists(updates.display_order, id)
    if (taken) {
      throw new AppError(
        `Ya existe otra etiqueta con el orden ${updates.display_order}. Elige otro número.`,
        'TAG_DISPLAY_ORDER_TAKEN'
      )
    }
    payload.display_order = updates.display_order
  }

  if (updates.name !== undefined) payload.name = updates.name

  if (updates.slug !== undefined) {
    payload.slug = await generateUniqueTagSlug(updates.slug, id)
  } else if (updates.name !== undefined) {
    payload.slug = await generateUniqueTagSlug(updates.name, id)
  }

  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tags')
    .update(payload)
    .eq('id', id)
    .select(COLUMNS)
    .single()

  handleError(error)

  return data as Tag
}

// Borrado físico permitido aunque tenga camisetas asociadas: tshirt_tags.tag_id
// tiene ON DELETE CASCADE (ver 20260729000001_tshirt_tags.sql), así que
// eliminar la etiqueta ya elimina únicamente las filas de tshirt_tags sin
// tocar las camisetas.
export async function deleteTag(id: string): Promise<void> {
  const supabase = await createClient()
  const { error } = await supabase.from('tags').delete().eq('id', id)

  handleError(error)
}

// Etiquetas agrupadas por categoría, restringidas a camisetas visibles del
// género `genderSlug`. Batched para TODAS las categorías del género en una
// sola llamada (2 queries en paralelo, ninguna por categoría) — usado tanto
// por el dropdown del header (categoría -> sus tags, para cada género) como
// por el filtro de tienda (unión de todos los valores del Map = tags con
// producto visible en ese género, ver header_nav_service.ts / páginas de
// género).
export async function getTagsByCategoryForGender(genderSlug: string): Promise<Map<string, Tag[]>> {
  const genderId = await getGenderId(genderSlug)
  const visibleIds = await getVisibleTshirtIdsForGender(genderId)
  if (visibleIds.length === 0) return new Map()

  const supabase = await createClient()

  const [categoryResult, tagResult] = await Promise.all([
    supabase.from('tshirt_categories').select('tshirt_id, category_id').in('tshirt_id', visibleIds),
    supabase.from('tshirt_tags').select('tshirt_id, tags(*)').in('tshirt_id', visibleIds),
  ])

  handleError(categoryResult.error)
  handleError(tagResult.error)

  const categoryRows = (categoryResult.data ?? []) as unknown as { tshirt_id: string; category_id: string }[]
  const tagRows = (tagResult.data ?? []) as unknown as { tshirt_id: string; tags: Tag }[]

  const tagsByTshirt = new Map<string, Tag[]>()
  for (const row of tagRows) {
    tagsByTshirt.set(row.tshirt_id, [...(tagsByTshirt.get(row.tshirt_id) ?? []), row.tags])
  }

  const tagsByCategory = new Map<string, Map<string, Tag>>()
  for (const row of categoryRows) {
    const tshirtTags = tagsByTshirt.get(row.tshirt_id)
    if (!tshirtTags || tshirtTags.length === 0) continue

    const bucket = tagsByCategory.get(row.category_id) ?? new Map<string, Tag>()
    for (const tag of tshirtTags) bucket.set(tag.id, tag)
    tagsByCategory.set(row.category_id, bucket)
  }

  const result = new Map<string, Tag[]>()
  for (const [categoryId, tagMap] of tagsByCategory) {
    result.set(categoryId, Array.from(tagMap.values()).sort((a, b) => a.display_order - b.display_order))
  }

  return result
}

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
