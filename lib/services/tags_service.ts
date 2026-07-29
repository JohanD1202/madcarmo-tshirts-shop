import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import { getGenderId, getVisibleTshirtIdsForGender } from '@/lib/services/genders_service'
import type { Tag } from '@/types/database'

// Todas las etiquetas disponibles. Sin display_order (a diferencia de
// categories/genders): el catálogo de tags no tiene CRUD todavía, se ordena
// alfabéticamente.
export async function getTags(): Promise<Tag[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('tags')
    .select('id, name, slug, created_at')
    .order('name', { ascending: true })

  handleError(error)

  return data ?? []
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
    result.set(categoryId, Array.from(tagMap.values()).sort((a, b) => a.name.localeCompare(b.name)))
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

  return Array.from(uniqueTags.values()).sort((a, b) => a.name.localeCompare(b.name))
}
