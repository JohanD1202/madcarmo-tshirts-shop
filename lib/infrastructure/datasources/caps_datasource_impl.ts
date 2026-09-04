import { createClient } from '@/lib/supabase/server'
import { sanitizeIlikeSearchTerm } from '@/lib/utils/search_filter'
import type { Cap, CapImage, CapInsert, CapUpdate, CapVariant, CapVariantInsert, Category, Tag } from '@/types/database'
import { handleError } from '@/lib/errors/app_error'
import type { CapsDatasource, CapsPageFilters, CapsPageParams, CapsPageResult } from './caps_datasource'

const TABLE = 'cap'
const IMAGE_TABLE = 'cap_images'
const VARIANTS_TABLE = 'cap_variants'
const CATEGORIES_JUNCTION = 'cap_categories'
const TAGS_JUNCTION = 'cap_tags'

// Mismo criterio que buildNameOrReferenceFilter en tshirts_datasource_impl.ts.
// SEGURIDAD (Fase 2 · M3): término saneado con allowlist estricta antes de
// interpolarlo en el filtro `.or()` de PostgREST. null si queda vacío.
function buildNameOrReferenceFilter(search: string): string | null {
  const term = sanitizeIlikeSearchTerm(search)
  if (!term) return null
  return `name.ilike.%${term}%,reference.ilike.%${term}%`
}

const SELECT_COLUMNS = `
  *,
  genders (*),
  cap_images (id, cap_id, url, sequence),
  cap_variants (id, cap_id, size, available),
  cap_categories (categories (*)),
  cap_tags (tags (*))
`

// Shape crudo que devuelve Supabase antes de aplanar las tablas puente — ver
// mapCapRow. Mismo patrón que RawTshirtRow/mapTshirtRow en
// tshirts_datasource_impl.ts.
type RawCapRow = Omit<Cap, 'categories' | 'tags'> & {
  cap_categories?: { categories: Category }[] | null
  cap_tags?: { tags: Tag }[] | null
}

function mapCapRow(row: RawCapRow): Cap {
  const { cap_categories, cap_tags, ...rest } = row
  return {
    ...rest,
    categories: (cap_categories ?? []).map((entry) => entry.categories),
    tags: (cap_tags ?? []).map((entry) => entry.tags),
  } as Cap
}

// Mismo patrón que TshirtsDatasourceImpl (ver tshirts_datasource_impl.ts):
// gender_id sigue siendo columna directa de `cap` (no junction, ver
// caps_datasource.ts), category_ids/tag_ids sí son tablas puente
// (cap_categories/cap_tags, ver 20260828000003_cap_categories_and_tags.sql)
// desde que Gorras soporta colecciones/etiquetas.
export class CapsDatasourceImpl implements CapsDatasource {

  private async capIdsForCategoryIds(categoryIds: string[]): Promise<string[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(CATEGORIES_JUNCTION)
      .select('cap_id')
      .in('category_id', categoryIds)

    handleError(error)

    return Array.from(new Set((data ?? []).map((row) => row.cap_id as string)))
  }

  private async capIdsForTagIds(tagIds: string[]): Promise<string[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TAGS_JUNCTION)
      .select('cap_id')
      .in('tag_id', tagIds)

    handleError(error)

    return Array.from(new Set((data ?? []).map((row) => row.cap_id as string)))
  }

  // Intersecta ids explícitos + filtro por colección + filtro por etiqueta
  // (mismo criterio que resolveFilterIds en tshirts_datasource_impl.ts, sin
  // "categoría activa": Gorras no depende de eso para onlyPublic, solo de
  // is_visible — ver getCapsPage más abajo).
  private async resolveFilterIds(filters: CapsPageFilters): Promise<string[] | null> {
    const sets: string[][] = []

    if (filters.ids) sets.push(filters.ids)
    if (filters.categoryIds?.length) sets.push(await this.capIdsForCategoryIds(filters.categoryIds))
    if (filters.tagIds?.length) sets.push(await this.capIdsForTagIds(filters.tagIds))

    if (sets.length === 0) return null

    return sets.reduce((acc, current) => {
      const currentSet = new Set(current)
      return acc.filter((id) => currentSet.has(id))
    })
  }

  // Reemplaza por completo las filas de una tabla puente para una gorra
  // (delete-then-insert) — mismo patrón que syncJunction en
  // tshirts_datasource_impl.ts.
  private async syncJunction(
    table: typeof CATEGORIES_JUNCTION | typeof TAGS_JUNCTION,
    otherColumn: 'category_id' | 'tag_id',
    capId: string,
    ids: string[]
  ): Promise<void> {
    const supabase = await createClient()

    const { error: deleteError } = await supabase.from(table).delete().eq('cap_id', capId)
    handleError(deleteError)

    if (ids.length === 0) return

    const { error: insertError } = await supabase
      .from(table)
      .insert(ids.map((id) => ({ cap_id: capId, [otherColumn]: id })))

    handleError(insertError)
  }

  private syncCategories(capId: string, categoryIds: string[]): Promise<void> {
    return this.syncJunction(CATEGORIES_JUNCTION, 'category_id', capId, categoryIds)
  }

  private syncTags(capId: string, tagIds: string[]): Promise<void> {
    return this.syncJunction(TAGS_JUNCTION, 'tag_id', capId, tagIds)
  }

  async getAllCaps(): Promise<Cap[]> {
    const supabase = await createClient()
    const { data, error } = await supabase.from(TABLE).select(SELECT_COLUMNS)

    handleError(error)

    return ((data ?? []) as unknown as RawCapRow[]).map(mapCapRow)
  }

  async getCapsPage(filters: CapsPageFilters, params: CapsPageParams): Promise<CapsPageResult> {
    const supabase = await createClient()
    const from = (params.page - 1) * params.pageSize
    const to = from + params.pageSize - 1

    const filterIds = await this.resolveFilterIds(filters)
    if (filterIds !== null && filterIds.length === 0) return { items: [], total: 0 }

    let query = supabase.from(TABLE).select(SELECT_COLUMNS, { count: 'exact' })

    const searchFilter = (filters.search ?? '').trim() ? buildNameOrReferenceFilter(filters.search!) : null
    if (searchFilter) query = query.or(searchFilter)
    if (filterIds !== null) query = query.in('id', filterIds)
    if (filters.genderIds?.length) query = query.in('gender_id', filters.genderIds)

    if (filters.onlyPublic) {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'visible') {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'hidden') {
      query = query.eq('is_visible', false)
    }

    if (filters.madeToOrder) query = query.eq('made_to_order', true)

    const { data, error, count } = await query
      .order(filters.orderBy === 'display_order' ? 'display_order' : 'created_at', {
        ascending: filters.orderBy === 'display_order',
      })
      .range(from, to)

    handleError(error)

    return { items: ((data ?? []) as unknown as RawCapRow[]).map(mapCapRow), total: count ?? 0 }
  }

  async getCapById(id: string): Promise<Cap | null> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle()

    handleError(error)

    return data ? mapCapRow(data as unknown as RawCapRow) : null
  }

  async getCapBySlug(slug: string, onlyPublic: boolean): Promise<Cap | null> {
    const supabase = await createClient()

    let query = supabase.from(TABLE).select(SELECT_COLUMNS).eq('slug', slug)
    if (onlyPublic) query = query.eq('is_visible', true)

    const { data, error } = await query.maybeSingle()

    handleError(error)

    return data ? mapCapRow(data as unknown as RawCapRow) : null
  }

  async slugExists(slug: string, excludeId?: string): Promise<boolean> {
    const supabase = await createClient()
    let query = supabase.from(TABLE).select('id').eq('slug', slug).limit(1)

    if (excludeId) query = query.neq('id', excludeId)

    const { data, error } = await query

    handleError(error)

    return (data?.length ?? 0) > 0
  }

  async createCap(cap: CapInsert): Promise<Cap> {
    const { category_ids, tag_ids, ...rest } = cap
    const supabase = await createClient()

    const { data, error } = await supabase
      .from(TABLE)
      .insert(rest)
      .select('id')
      .single()

    handleError(error)

    const newId = (data as { id: string }).id
    await this.syncCategories(newId, category_ids)
    // tag_ids es opcional (a diferencia de category_ids) — se sincroniza
    // siempre con `?? []`, mismo criterio que syncTags en
    // tshirts_datasource_impl.ts.
    await this.syncTags(newId, tag_ids ?? [])

    const created = await this.getCapById(newId)
    return created as Cap
  }

  async updateCap(id: string, updates: CapUpdate): Promise<Cap> {
    const { category_ids, tag_ids, ...rest } = updates
    const supabase = await createClient()

    if (Object.keys(rest).length > 0) {
      const { error } = await supabase.from(TABLE).update(rest).eq('id', id)
      handleError(error)
    }

    if (category_ids) await this.syncCategories(id, category_ids)
    // tag_ids sí puede ser legítimamente [] (vaciar todas las etiquetas) —
    // se distingue "no vino en el payload" (undefined) de "vino vacío" ([]),
    // mismo criterio que updateTshirt.
    if (tag_ids !== undefined) await this.syncTags(id, tag_ids)

    const updated = await this.getCapById(id)
    return updated as Cap
  }

  // Sin borrado manual de cap_images/cap_variants/cap_categories/cap_tags
  // antes del DELETE: todas tienen ON DELETE CASCADE hacia cap (ver
  // 20260827000000_caps_product_type.sql /
  // 20260828000003_cap_categories_and_tags.sql), así que la base de datos
  // las elimina sola. Los objetos de Storage sí se limpian aparte (ver
  // deleteCapAction en admin_caps_actions.ts) porque el cascade de la base no
  // toca Storage.
  async deleteCap(id: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase.from(TABLE).delete().eq('id', id)

    handleError(error)
  }

  async addImage(capId: string, url: string, sequence: number): Promise<CapImage> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .insert({ cap_id: capId, url, sequence })
      .select()
      .single()

    handleError(error)

    return data
  }

  async deleteImage(imageId: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase.from(IMAGE_TABLE).delete().eq('id', imageId)

    handleError(error)
  }

  async getImagesByCapId(capId: string): Promise<CapImage[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .select('id, cap_id, url, sequence')
      .eq('cap_id', capId)
      .order('sequence', { ascending: true })

    handleError(error)

    return data ?? []
  }

  async updateImageSequence(imageId: string, sequence: number): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase.from(IMAGE_TABLE).update({ sequence }).eq('id', imageId)

    handleError(error)
  }

  async addVariant(variant: CapVariantInsert): Promise<CapVariant> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(VARIANTS_TABLE)
      .insert(variant)
      .select()
      .single()

    handleError(error)

    return data
  }
}
