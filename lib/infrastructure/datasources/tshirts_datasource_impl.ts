import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import type { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert, Category, Gender, Tag } from '@/types/database'
import { handleError } from '@/lib/errors/app_error'
import type { TshirtsDatasource, TshirtsPageFilters, TshirtsPageParams, TshirtsPageResult, TshirtRankingRow } from './tshirts_datasource'
import { sanitizeIlikeSearchTerm } from '@/lib/utils/search_filter'

const TABLE = 'tshirt'
const IMAGE_TABLE = 'image'
const VARIANTS_TABLE = 'tshirt_variants'
const CATEGORIES_JUNCTION = 'tshirt_categories'
const GENDERS_JUNCTION = 'tshirt_genders'
const TAGS_JUNCTION = 'tshirt_tags'

// El buscador matchea tanto `name` como `reference` (ej. "MDC-0042") en un
// único input (ver AdminTshirtsFilterForm / búsqueda pública) — un OR de dos
// ilike sobre la misma query, sin round-trips adicionales.
//
// SEGURIDAD (Fase 2 · M3): el término se sanea con allowlist estricta
// (sanitizeIlikeSearchTerm) ANTES de interpolarlo — así ningún carácter
// puede romper la estructura del filtro `.or()` de PostgREST (inyección de
// filtro). Devuelve null si el término saneado queda vacío: el llamador
// omite el filtro en vez de aplicar un `.or()` que matchearía de más.
function buildNameOrReferenceFilter(search: string): string | null {
  const term = sanitizeIlikeSearchTerm(search)
  if (!term) return null
  return `name.ilike.%${term}%,reference.ilike.%${term}%`
}

const FULL_SELECT_COLUMNS = `
  *,
  image (id, tshirt_id, url, sequence),
  tshirt_variants (id, tshirt_id, color, size, available),
  tshirt_categories (categories (*)),
  tshirt_genders (genders (*)),
  tshirt_tags (tags (*))
`

// Shape crudo que devuelve Supabase antes de aplanar las tablas puente — ver
// mapTshirtRow. `tshirt_categories`/`tshirt_genders`/`tshirt_tags` llegan
// como arrays de filas de la tabla puente con el recurso embebido, no como
// el array plano que espera el tipo Tshirt de la app.
type RawTshirtRow = Omit<Tshirt, 'categories' | 'genders' | 'tags'> & {
  tshirt_categories?: { categories: Category }[] | null
  tshirt_genders?: { genders: Gender }[] | null
  tshirt_tags?: { tags: Tag }[] | null
}

function mapTshirtRow(row: RawTshirtRow): Tshirt {
  const { tshirt_categories, tshirt_genders, tshirt_tags, ...rest } = row
  return {
    ...rest,
    categories: (tshirt_categories ?? []).map((entry) => entry.categories),
    genders: (tshirt_genders ?? []).map((entry) => entry.genders),
    tags: (tshirt_tags ?? []).map((entry) => entry.tags),
  } as Tshirt
}

// Camisetas con AL MENOS UNA categoría activa (semántica OR, ver comentario
// original más abajo) — a nivel de MÓDULO (no de instancia) y envuelta en
// React cache(): Home (4 secciones de género + Sale), search_service, y
// cualquier getPublicTshirtsPage/getTshirtBySlug con onlyPublic:true la
// resuelven varias veces dentro del MISMO request (cada servicio instancia
// su propio TshirtsDatasourceImpl, pero todos importan este mismo módulo,
// así que comparten esta única función cacheada) — sin esto, cada llamada
// disparaba la misma consulta a tshirt_categories otra vez. Deduplicación
// por request (React cache()), nunca entre requests/usuarios distintos.
const getActiveCategoryTshirtIds = cache(async (): Promise<string[]> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from(CATEGORIES_JUNCTION)
    .select('tshirt_id, categories!inner(active)')
    .eq('categories.active', true)

  handleError(error)

  return Array.from(new Set((data ?? []).map((row) => row.tshirt_id as string)))
})

export class TshirtsDatasourceImpl implements TshirtsDatasource {

  // Ids de camisetas cuya tabla puente tshirt_categories contiene alguna de
  // estas categorías (semántica OR: cualquiera de las categoryIds listadas).
  private async tshirtIdsForCategoryIds(categoryIds: string[]): Promise<string[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(CATEGORIES_JUNCTION)
      .select('tshirt_id')
      .in('category_id', categoryIds)

    handleError(error)

    return Array.from(new Set((data ?? []).map((row) => row.tshirt_id as string)))
  }

  // Mismo criterio que tshirtIdsForCategoryIds, para géneros.
  private async tshirtIdsForGenderIds(genderIds: string[]): Promise<string[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(GENDERS_JUNCTION)
      .select('tshirt_id')
      .in('gender_id', genderIds)

    handleError(error)

    return Array.from(new Set((data ?? []).map((row) => row.tshirt_id as string)))
  }

  // Mismo criterio que tshirtIdsForCategoryIds, para etiquetas.
  private async tshirtIdsForTagIds(tagIds: string[]): Promise<string[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TAGS_JUNCTION)
      .select('tshirt_id')
      .in('tag_id', tagIds)

    handleError(error)

    return Array.from(new Set((data ?? []).map((row) => row.tshirt_id as string)))
  }

  // Camisetas con AL MENOS UNA categoría activa (semántica OR: agregar una
  // segunda categoría inactiva a un producto nunca lo oculta si la otra
  // sigue activa). Reemplaza el antiguo join `categories!inner(active)`
  // directo sobre tshirt.category_id. Delega en la función de módulo
  // cacheada de arriba (getActiveCategoryTshirtIds) en vez de repetir la
  // consulta acá.
  private tshirtIdsWithActiveCategory(): Promise<string[]> {
    return getActiveCategoryTshirtIds()
  }

  // Intersecta todos los criterios de id aplicables (ids explícitos, filtro
  // por categorías, por géneros, y visibilidad pública) en un único set de
  // ids a aplicar con `.in('id', ...)` sobre la query principal. Devuelve
  // null si ningún filtro de este tipo aplica (no restringe por id en
  // absoluto, distinto de un array vacío que sí restringe a "ningún resultado").
  private async resolveFilterIds(filters: TshirtsPageFilters): Promise<string[] | null> {
    const sets: string[][] = []

    if (filters.ids) sets.push(filters.ids)
    if (filters.categoryIds?.length) sets.push(await this.tshirtIdsForCategoryIds(filters.categoryIds))
    if (filters.genderIds?.length) sets.push(await this.tshirtIdsForGenderIds(filters.genderIds))
    if (filters.tagIds?.length) sets.push(await this.tshirtIdsForTagIds(filters.tagIds))
    if (filters.onlyPublic) sets.push(await this.tshirtIdsWithActiveCategory())

    if (sets.length === 0) return null

    return sets.reduce((acc, current) => {
      const currentSet = new Set(current)
      return acc.filter((id) => currentSet.has(id))
    })
  }

  // Reemplaza por completo las filas de una tabla puente para una camiseta
  // (delete-then-insert), usado tanto en creación como en edición — mismo
  // patrón simple de "reemplazo total" que ya usa el código para reordenar
  // imágenes, en vez de calcular un diff fila por fila.
  private async syncJunction(
    table: typeof CATEGORIES_JUNCTION | typeof GENDERS_JUNCTION | typeof TAGS_JUNCTION,
    tshirtIdColumn: 'tshirt_id',
    otherColumn: 'category_id' | 'gender_id' | 'tag_id',
    tshirtId: string,
    ids: string[]
  ): Promise<void> {
    const supabase = await createClient()

    const { error: deleteError } = await supabase.from(table).delete().eq(tshirtIdColumn, tshirtId)
    handleError(deleteError)

    if (ids.length === 0) return

    const { error: insertError } = await supabase
      .from(table)
      .insert(ids.map((id) => ({ [tshirtIdColumn]: tshirtId, [otherColumn]: id })))

    handleError(insertError)
  }

  private syncCategories(tshirtId: string, categoryIds: string[]): Promise<void> {
    return this.syncJunction(CATEGORIES_JUNCTION, 'tshirt_id', 'category_id', tshirtId, categoryIds)
  }

  private syncGenders(tshirtId: string, genderIds: string[]): Promise<void> {
    return this.syncJunction(GENDERS_JUNCTION, 'tshirt_id', 'gender_id', tshirtId, genderIds)
  }

  private syncTags(tshirtId: string, tagIds: string[]): Promise<void> {
    return this.syncJunction(TAGS_JUNCTION, 'tshirt_id', 'tag_id', tshirtId, tagIds)
  }

  async getAllTshirts(): Promise<Tshirt[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(FULL_SELECT_COLUMNS)

    handleError(error)

    return ((data ?? []) as unknown as RawTshirtRow[]).map(mapTshirtRow)
  }

  async getTshirtsPage(filters: TshirtsPageFilters, params: TshirtsPageParams): Promise<TshirtsPageResult> {
    const supabase = await createClient()
    const from = (params.page - 1) * params.pageSize
    const to = from + params.pageSize - 1

    const filterIds = await this.resolveFilterIds(filters)
    if (filterIds !== null && filterIds.length === 0) return { items: [], total: 0 }

    let query = supabase.from(TABLE).select(FULL_SELECT_COLUMNS, { count: 'exact' })

    const searchFilter = filters.search ? buildNameOrReferenceFilter(filters.search) : null
    if (searchFilter) query = query.or(searchFilter)
    if (filterIds !== null) query = query.in('id', filterIds)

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

    return { items: ((data ?? []) as unknown as RawTshirtRow[]).map(mapTshirtRow), total: count ?? 0 }
  }

  // SELECT liviano (sin joins de imagen/variantes) sobre todo el conjunto
  // filtrado, sin range() — usado por tshirts_service.getSortedPublicTshirtsPage
  // para calcular el orden por promoción antes de paginar. Los filtros deben
  // mantenerse en sync con getTshirtsPage (mismo criterio, distinta columna set).
  async getTshirtRankingRows(filters: TshirtsPageFilters): Promise<TshirtRankingRow[]> {
    const supabase = await createClient()

    const filterIds = await this.resolveFilterIds(filters)
    if (filterIds !== null && filterIds.length === 0) return []

    let query = supabase
      .from(TABLE)
      .select('id, price, created_at, display_order, tshirt_categories(category_id), tshirt_tags(tag_id), tshirt_genders(gender_id)')

    const searchFilter = filters.search ? buildNameOrReferenceFilter(filters.search) : null
    if (searchFilter) query = query.or(searchFilter)
    if (filterIds !== null) query = query.in('id', filterIds)

    if (filters.onlyPublic) {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'visible') {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'hidden') {
      query = query.eq('is_visible', false)
    }

    if (filters.madeToOrder) query = query.eq('made_to_order', true)

    const { data, error } = await query.order('created_at', { ascending: false })

    handleError(error)

    const rows = (data ?? []) as unknown as {
      id: string
      price: number
      created_at: string
      display_order: number
      tshirt_categories: { category_id: string }[] | null
      tshirt_tags: { tag_id: string }[] | null
      tshirt_genders: { gender_id: string }[] | null
    }[]

    return rows.map((row) => ({
      id: row.id,
      price: row.price,
      categoryIds: (row.tshirt_categories ?? []).map((entry) => entry.category_id),
      tagIds: (row.tshirt_tags ?? []).map((entry) => entry.tag_id),
      genderIds: (row.tshirt_genders ?? []).map((entry) => entry.gender_id),
      createdAt: row.created_at,
      displayOrder: row.display_order,
    }))
  }

  // Filas completas (imagen + variantes) para un conjunto de ids ya elegido
  // (ej. la página resultante de getTshirtRankingRows ordenado + recortado).
  async getTshirtsByIds(ids: string[]): Promise<Tshirt[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(FULL_SELECT_COLUMNS)
      .in('id', ids)

    handleError(error)

    return ((data ?? []) as unknown as RawTshirtRow[]).map(mapTshirtRow)
  }

  // Títulos distintos de camisetas públicas (visibles + categoría activa)
  // que matchean `query` — fuente de la columna "Sugerencias" del buscador.
  // Solo busca por `name` hoy; nuevos campos (descripción, etiquetas,
  // colección, artista, género) se agregan como funciones hermanas y se
  // combinan en lib/services/search_service.ts, sin tocar esta.
  async searchTitleSuggestions(query: string, limit: number): Promise<string[]> {
    const supabase = await createClient()

    const activeIds = await this.tshirtIdsWithActiveCategory()
    if (activeIds.length === 0) return []

    const { data, error } = await supabase
      .from(TABLE)
      .select('name')
      .eq('is_visible', true)
      .in('id', activeIds)
      .ilike('name', `%${query}%`)
      .order('name')
      // Trae un margen por encima de `limit` porque varias camisetas pueden
      // compartir el mismo `name` — se deduplica después en JS (Supabase no
      // ofrece DISTINCT vía el cliente JS).
      .limit(limit * 4)

    handleError(error)

    const seen = new Set<string>()
    const suggestions: string[] = []

    for (const row of (data ?? []) as { name: string }[]) {
      const name = row.name.trim()
      const key = name.toLowerCase()
      if (seen.has(key)) continue
      seen.add(key)
      suggestions.push(name)
      if (suggestions.length >= limit) break
    }

    return suggestions
  }

  async getTshirtBySlug(slug: string, onlyPublic: boolean): Promise<Tshirt | null> {
    const supabase = await createClient()

    let query = supabase.from(TABLE).select(FULL_SELECT_COLUMNS).eq('slug', slug)

    if (onlyPublic) {
      const activeIds = await this.tshirtIdsWithActiveCategory()
      if (activeIds.length === 0) return null
      query = query.eq('is_visible', true).in('id', activeIds)
    }

    const { data, error } = await query.maybeSingle()

    handleError(error)

    return data ? mapTshirtRow(data as unknown as RawTshirtRow) : null
  }

  async slugExists(slug: string, excludeId?: string): Promise<boolean> {
    const supabase = await createClient()
    let query = supabase.from(TABLE).select('id').eq('slug', slug).limit(1)

    if (excludeId) query = query.neq('id', excludeId)

    const { data, error } = await query

    handleError(error)

    return (data?.length ?? 0) > 0
  }

  async getTshirtById(id: string): Promise<Tshirt | null> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(FULL_SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle()

    handleError(error)

    return data ? mapTshirtRow(data as unknown as RawTshirtRow) : null
  }

  async createTshirt(tshirt: TshirtInsert): Promise<Tshirt> {
    const { category_ids, gender_ids, tag_ids, ...rest } = tshirt
    const supabase = await createClient()

    const { data, error } = await supabase
      .from(TABLE)
      .insert(rest)
      .select('id')
      .single()

    handleError(error)

    const newId = (data as { id: string }).id
    await this.syncCategories(newId, category_ids)
    await this.syncGenders(newId, gender_ids)
    // A diferencia de category_ids/gender_ids (siempre presentes y no
    // vacíos), tag_ids es opcional — se sincroniza siempre con `?? []` para
    // que crear sin etiquetas no sea un caso especial (delete no-op, sin insert).
    await this.syncTags(newId, tag_ids ?? [])

    const created = await this.getTshirtById(newId)
    return created as Tshirt
  }

  async updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt> {
    const { category_ids, gender_ids, tag_ids, ...rest } = updates
    const supabase = await createClient()

    if (Object.keys(rest).length > 0) {
      const { error } = await supabase.from(TABLE).update(rest).eq('id', id)
      handleError(error)
    }

    if (category_ids) await this.syncCategories(id, category_ids)
    if (gender_ids) await this.syncGenders(id, gender_ids)
    // tag_ids sí puede ser legítimamente [] (vaciar todas las etiquetas), a
    // diferencia de category_ids/gender_ids que nunca son vacíos — por eso
    // se distingue explícitamente "no vino en el payload" (undefined) de
    // "vino vacío" ([]), en vez de un chequeo truthy.
    if (tag_ids !== undefined) await this.syncTags(id, tag_ids)

    const updated = await this.getTshirtById(id)
    return updated as Tshirt
  }

  async deleteTshirt(id: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('id', id)

    handleError(error)
  }

  async addImage(tshirtId: string, url: string, sequence: number): Promise<TshirtImage> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .insert({ tshirt_id: tshirtId, url, sequence })
      .select()
      .single()

    handleError(error)

    return data
  }

  async deleteImage(imageId: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(IMAGE_TABLE)
      .delete()
      .eq('id', imageId)

    handleError(error)
  }

  // Un solo DELETE con `.in('id', ...)` en vez de uno por imagen (ver
  // deleteTshirtAction) — mismo efecto final, sin round-trips por fila.
  async deleteImages(imageIds: string[]): Promise<void> {
    if (imageIds.length === 0) return

    const supabase = await createClient()
    const { error } = await supabase
      .from(IMAGE_TABLE)
      .delete()
      .in('id', imageIds)

    handleError(error)
  }

  async getImagesByTshirtId(tshirtId: string): Promise<TshirtImage[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .select('id, tshirt_id, url, sequence')
      .eq('tshirt_id', tshirtId)
      .order('sequence', { ascending: true })

    handleError(error)

    return data ?? []
  }

  async updateImageSequence(imageId: string, sequence: number): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(IMAGE_TABLE)
      .update({ sequence })
      .eq('id', imageId)

    handleError(error)
  }

  async addVariant(variant: TshirtVariantInsert): Promise<TshirtVariant> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(VARIANTS_TABLE)
      .insert(variant)
      .select()
      .single()

    handleError(error)

    return data
  }

  async addVariants(variants: TshirtVariantInsert[]): Promise<TshirtVariant[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(VARIANTS_TABLE)
      .insert(variants)
      .select()

    handleError(error)

    return data ?? []
  }

  async updateVariant(id: string, updates: Partial<Pick<TshirtVariant, 'available'>>): Promise<TshirtVariant> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(VARIANTS_TABLE)
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    handleError(error)

    return data
  }

  async deleteVariant(id: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(VARIANTS_TABLE)
      .delete()
      .eq('id', id)

    handleError(error)
  }

  // Un solo DELETE con `.in('id', ...)` en vez de uno por variante (ver
  // deleteTshirtAction) — mismo efecto final, sin round-trips por fila.
  async deleteVariants(ids: string[]): Promise<void> {
    if (ids.length === 0) return

    const supabase = await createClient()
    const { error } = await supabase
      .from(VARIANTS_TABLE)
      .delete()
      .in('id', ids)

    handleError(error)
  }
}
