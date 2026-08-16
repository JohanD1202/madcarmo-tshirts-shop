import { createClient } from '@/lib/supabase/server'
import type { Cap, CapImage, CapInsert, CapUpdate, CapVariant, CapVariantInsert } from '@/types/database'
import { handleError } from '@/lib/errors/app_error'
import type { CapsDatasource, CapsPageFilters, CapsPageParams, CapsPageResult } from './caps_datasource'

const TABLE = 'cap'
const IMAGE_TABLE = 'cap_images'
const VARIANTS_TABLE = 'cap_variants'

// Mismo criterio que buildNameOrReferenceFilter en tshirts_datasource_impl.ts
// (name O reference, coma escapada por el separador de .or() de PostgREST).
function buildNameOrReferenceFilter(search: string): string {
  const term = search.replace(/,/g, '\\,')
  return `name.ilike.%${term}%,reference.ilike.%${term}%`
}

const SELECT_COLUMNS = `
  *,
  genders (*),
  cap_images (id, cap_id, url, sequence),
  cap_variants (id, cap_id, size, available)
`

// Mismo patrón que TshirtsDatasourceImpl (ver tshirts_datasource_impl.ts),
// reducido a lo que Gorras necesita hoy: sin tablas puente de categoría/
// género/etiqueta (gender_id es una columna directa de `cap`, no una tabla
// puente) ni lógica de "categoría activa" (Gorras no tiene categorías).
export class CapsDatasourceImpl implements CapsDatasource {

  async getAllCaps(): Promise<Cap[]> {
    const supabase = await createClient()
    const { data, error } = await supabase.from(TABLE).select(SELECT_COLUMNS)

    handleError(error)

    return (data ?? []) as unknown as Cap[]
  }

  async getCapsPage(filters: CapsPageFilters, params: CapsPageParams): Promise<CapsPageResult> {
    const supabase = await createClient()
    const from = (params.page - 1) * params.pageSize
    const to = from + params.pageSize - 1

    if (filters.ids !== undefined && filters.ids.length === 0) return { items: [], total: 0 }

    let query = supabase.from(TABLE).select(SELECT_COLUMNS, { count: 'exact' })

    if (filters.search) query = query.or(buildNameOrReferenceFilter(filters.search))
    if (filters.ids !== undefined) query = query.in('id', filters.ids)
    if (filters.genderIds?.length) query = query.in('gender_id', filters.genderIds)

    if (filters.onlyPublic) {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'visible') {
      query = query.eq('is_visible', true)
    } else if (filters.visibility === 'hidden') {
      query = query.eq('is_visible', false)
    }

    const { data, error, count } = await query
      .order(filters.orderBy === 'display_order' ? 'display_order' : 'created_at', {
        ascending: filters.orderBy === 'display_order',
      })
      .range(from, to)

    handleError(error)

    return { items: (data ?? []) as unknown as Cap[], total: count ?? 0 }
  }

  async getCapById(id: string): Promise<Cap | null> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle()

    handleError(error)

    return (data as unknown as Cap) ?? null
  }

  async getCapBySlug(slug: string, onlyPublic: boolean): Promise<Cap | null> {
    const supabase = await createClient()

    let query = supabase.from(TABLE).select(SELECT_COLUMNS).eq('slug', slug)
    if (onlyPublic) query = query.eq('is_visible', true)

    const { data, error } = await query.maybeSingle()

    handleError(error)

    return (data as unknown as Cap) ?? null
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
    const supabase = await createClient()

    const { data, error } = await supabase
      .from(TABLE)
      .insert(cap)
      .select('id')
      .single()

    handleError(error)

    const newId = (data as { id: string }).id
    const created = await this.getCapById(newId)
    return created as Cap
  }

  async updateCap(id: string, updates: CapUpdate): Promise<Cap> {
    const supabase = await createClient()

    if (Object.keys(updates).length > 0) {
      const { error } = await supabase.from(TABLE).update(updates).eq('id', id)
      handleError(error)
    }

    const updated = await this.getCapById(id)
    return updated as Cap
  }

  // Sin borrado manual de cap_images/cap_variants antes del DELETE: ambas
  // tienen ON DELETE CASCADE hacia cap (ver
  // 20260827000000_caps_product_type.sql), así que la base de datos las
  // elimina sola. Los objetos de Storage sí se limpian aparte (ver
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
