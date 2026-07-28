import { createClient } from '@/lib/supabase/server'
import type { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from '@/types/database'
import { handleError } from '@/lib/errors/app_error'
import type { TshirtsDatasource, TshirtsPageFilters, TshirtsPageParams, TshirtsPageResult, TshirtRankingRow } from './tshirts_datasource'

const TABLE = 'tshirt'
const IMAGE_TABLE = 'image'
const VARIANTS_TABLE = 'tshirt_variants'

export class TshirtsDatasourceImpl implements TshirtsDatasource {

  async getAllTshirts(): Promise<Tshirt[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(`
        *,
        image (id, tshirt_id, url, sequence),
        tshirt_variants (id, tshirt_id, color, size, available)
        `
      )

      handleError(error)

    return data ?? []
  }

  async getTshirtsPage(filters: TshirtsPageFilters, params: TshirtsPageParams): Promise<TshirtsPageResult> {
    const supabase = await createClient()
    const from = (params.page - 1) * params.pageSize
    const to = from + params.pageSize - 1

    // categories!inner solo se agrega para la vista pública: permite filtrar
    // por categories.active, pero excluiría (correctamente) camisetas sin
    // categoría de un listado público — el formulario de admin ya exige
    // categoría en toda camiseta, así que en la práctica no descarta nada.
    const selectColumns = filters.onlyPublic
      ? `*, image (id, tshirt_id, url, sequence), tshirt_variants (id, tshirt_id, color, size, available), categories!inner(active)`
      : `*, image (id, tshirt_id, url, sequence), tshirt_variants (id, tshirt_id, color, size, available)`

    let query = supabase.from(TABLE).select(selectColumns, { count: 'exact' })

    if (filters.search) query = query.ilike('name', `%${filters.search}%`)
    if (filters.categoryId) query = query.eq('category_id', filters.categoryId)
    if (filters.gender) query = query.eq('gender', filters.gender)
    if (filters.ids) query = query.in('id', filters.ids)

    if (filters.onlyPublic) {
      query = query.eq('is_visible', true).eq('categories.active', true)
    } else if (filters.visibility === 'visible') {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'hidden') {
      query = query.eq('is_visible', false)
    }

    const { data, error, count } = await query
      .order('created_at', { ascending: false })
      .range(from, to)

    handleError(error)

    return { items: (data as Tshirt[] | null) ?? [], total: count ?? 0 }
  }

  // SELECT liviano (sin joins de imagen/variantes) sobre todo el conjunto
  // filtrado, sin range() — usado por tshirts_service.getSortedPublicTshirtsPage
  // para calcular el orden por promoción antes de paginar. Los filtros deben
  // mantenerse en sync con getTshirtsPage (mismo criterio, distinta columna set).
  async getTshirtRankingRows(filters: TshirtsPageFilters): Promise<TshirtRankingRow[]> {
    const supabase = await createClient()
    const selectColumns = filters.onlyPublic
      ? 'id, price, category_id, created_at, categories!inner(active)'
      : 'id, price, category_id, created_at'

    let query = supabase.from(TABLE).select(selectColumns)

    if (filters.search) query = query.ilike('name', `%${filters.search}%`)
    if (filters.categoryId) query = query.eq('category_id', filters.categoryId)
    if (filters.gender) query = query.eq('gender', filters.gender)
    if (filters.ids) query = query.in('id', filters.ids)

    if (filters.onlyPublic) {
      query = query.eq('is_visible', true).eq('categories.active', true)
    } else if (filters.visibility === 'visible') {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'hidden') {
      query = query.eq('is_visible', false)
    }

    const { data, error } = await query.order('created_at', { ascending: false })

    handleError(error)

    const rows = (data ?? []) as unknown as { id: string; price: number; category_id: string | null; created_at: string }[]

    return rows.map((row) => ({
      id: row.id,
      price: row.price,
      categoryId: row.category_id,
      createdAt: row.created_at,
    }))
  }

  // Filas completas (imagen + variantes) para un conjunto de ids ya elegido
  // (ej. la página resultante de getTshirtRankingRows ordenado + recortado).
  async getTshirtsByIds(ids: string[]): Promise<Tshirt[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(`*, image (id, tshirt_id, url, sequence), tshirt_variants (id, tshirt_id, color, size, available)`)
      .in('id', ids)

    handleError(error)

    return (data as Tshirt[] | null) ?? []
  }

  async getTshirtBySlug(slug: string, onlyPublic: boolean): Promise<Tshirt | null> {
    const supabase = await createClient()
    const selectColumns = onlyPublic
      ? `*, image (id, tshirt_id, url, sequence), tshirt_variants (id, tshirt_id, color, size, available), categories!inner(active)`
      : `*, image (id, tshirt_id, url, sequence), tshirt_variants (id, tshirt_id, color, size, available)`

    let query = supabase.from(TABLE).select(selectColumns).eq('slug', slug)

    if (onlyPublic) {
      query = query.eq('is_visible', true).eq('categories.active', true)
    }

    const { data, error } = await query.maybeSingle()

    handleError(error)

    return data as Tshirt | null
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
      .select(`
        *,
        image (id, tshirt_id, url, sequence),
        tshirt_variants (id, tshirt_id, color, size, available)`
      )
      .eq('id', id)
      .maybeSingle()

      handleError(error)

    return data
  }

  async createTshirt(tshirt: TshirtInsert): Promise<Tshirt> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .insert(tshirt)
      .select()
      .single()

      handleError(error)

    return data
  }

  async updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .update(updates)
      .eq('id', id)
      .select()
      .single()

      handleError(error)

    return data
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
}
