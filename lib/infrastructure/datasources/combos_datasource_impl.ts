import { createClient } from '@/lib/supabase/server'
import { sanitizeIlikeSearchTerm } from '@/lib/utils/search_filter'
import type { Combo, ComboImage, ComboInsert, ComboUpdate, Category, Tag, Size } from '@/types/database'
import { handleError, AppError } from '@/lib/errors/app_error'
import { compareSizes } from '@/lib/constants/size_order'
import type { CombosDatasource, CombosPageFilters, CombosPageParams, CombosPageResult } from './combos_datasource'

const TABLE = 'combo'
const IMAGE_TABLE = 'combo_images'
const CATEGORIES_JUNCTION = 'combo_categories'
const TAGS_JUNCTION = 'combo_tags'
const TSHIRT_ITEMS_TABLE = 'combo_tshirt_items'
const CAP_ITEMS_TABLE = 'combo_cap_items'
const SIZES_TABLE = 'combo_sizes'

// Mismo criterio que buildNameOrReferenceFilter en caps_datasource_impl.ts.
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
  combo_images (id, combo_id, url, sequence),
  combo_categories (categories (*)),
  combo_tags (tags (*)),
  combo_tshirt_items (id, combo_id, tshirt_id, quantity, color, tshirt (reference, name)),
  combo_cap_items (id, combo_id, cap_id, quantity, cap (reference, name, color, color_hex)),
  combo_sizes (size)
`

// Shape crudo que devuelve Supabase antes de aplanar las tablas puente — ver
// mapComboRow. Mismo patrón que RawCapRow en caps_datasource_impl.ts.
type RawComboRow = Omit<Combo, 'categories' | 'tags' | 'sizes'> & {
  combo_categories?: { categories: Category }[] | null
  combo_tags?: { tags: Tag }[] | null
  combo_sizes?: { size: Size }[] | null
}

function mapComboRow(row: RawComboRow): Combo {
  const { combo_categories, combo_tags, combo_sizes, ...rest } = row
  return {
    ...rest,
    categories: (combo_categories ?? []).map((entry) => entry.categories),
    tags: (combo_tags ?? []).map((entry) => entry.tags),
    // combo_sizes no tiene orden propio (refleja el orden en que el admin
    // las fue marcando al armar el Combo, no XS→S→M→L→XL→XXL) — se ordena
    // acá, en el único punto por el que pasan TODAS las lecturas de
    // Combo.sizes (getCombosPage/getCombo/getComboBySlug), para no
    // depender de que cada UI que lo consuma (ComboPurchasePanel.tsx,
    // app/combos/[slug]/page.tsx) lo vuelva a ordenar por su cuenta.
    sizes: (combo_sizes ?? []).map((entry) => entry.size).sort(compareSizes),
  } as Combo
}

// Mismo patrón que CapsDatasourceImpl (ver ese archivo): gender_id sigue
// siendo columna directa de `combo` (no junction), category_ids/tag_ids son
// tablas puente (combo_categories/combo_tags). Adicionalmente sincroniza
// combo_tshirt_items/combo_cap_items (qué camisetas/gorras y cuánta
// cantidad de cada una conforman el Combo — ver 20260829000000_combos.sql).
export class CombosDatasourceImpl implements CombosDatasource {

  private async comboIdsForCategoryIds(categoryIds: string[]): Promise<string[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(CATEGORIES_JUNCTION)
      .select('combo_id')
      .in('category_id', categoryIds)

    handleError(error)

    return Array.from(new Set((data ?? []).map((row) => row.combo_id as string)))
  }

  private async comboIdsForTagIds(tagIds: string[]): Promise<string[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TAGS_JUNCTION)
      .select('combo_id')
      .in('tag_id', tagIds)

    handleError(error)

    return Array.from(new Set((data ?? []).map((row) => row.combo_id as string)))
  }

  // Intersecta ids explícitos + filtro por colección + filtro por etiqueta
  // (mismo criterio que resolveFilterIds en caps_datasource_impl.ts).
  private async resolveFilterIds(filters: CombosPageFilters): Promise<string[] | null> {
    const sets: string[][] = []

    if (filters.ids) sets.push(filters.ids)
    if (filters.categoryIds?.length) sets.push(await this.comboIdsForCategoryIds(filters.categoryIds))
    if (filters.tagIds?.length) sets.push(await this.comboIdsForTagIds(filters.tagIds))

    if (sets.length === 0) return null

    return sets.reduce((acc, current) => {
      const currentSet = new Set(current)
      return acc.filter((id) => currentSet.has(id))
    })
  }

  // Reemplaza por completo las filas de una tabla puente para un Combo
  // (delete-then-insert) — mismo patrón que syncJunction en
  // caps_datasource_impl.ts.
  private async syncJunction(
    table: typeof CATEGORIES_JUNCTION | typeof TAGS_JUNCTION,
    otherColumn: 'category_id' | 'tag_id',
    comboId: string,
    ids: string[]
  ): Promise<void> {
    const supabase = await createClient()

    const { error: deleteError } = await supabase.from(table).delete().eq('combo_id', comboId)
    handleError(deleteError)

    if (ids.length === 0) return

    const { error: insertError } = await supabase
      .from(table)
      .insert(ids.map((id) => ({ combo_id: comboId, [otherColumn]: id })))

    handleError(insertError)
  }

  private syncCategories(comboId: string, categoryIds: string[]): Promise<void> {
    return this.syncJunction(CATEGORIES_JUNCTION, 'category_id', comboId, categoryIds)
  }

  private syncTags(comboId: string, tagIds: string[]): Promise<void> {
    return this.syncJunction(TAGS_JUNCTION, 'tag_id', comboId, tagIds)
  }

  // Mismo patrón delete-then-insert que syncJunction, pero con una columna
  // extra (`quantity`) — no se puede reutilizar syncJunction tal cual
  // porque esa solo inserta {combo_id, otherColumn}.
  private async syncTshirtItems(comboId: string, items: { tshirt_id: string; quantity: number; color?: string | null }[]): Promise<void> {
    const supabase = await createClient()

    const { error: deleteError } = await supabase.from(TSHIRT_ITEMS_TABLE).delete().eq('combo_id', comboId)
    handleError(deleteError)

    if (items.length === 0) return

    const { error: insertError } = await supabase
      .from(TSHIRT_ITEMS_TABLE)
      .insert(items.map((item) => ({ combo_id: comboId, tshirt_id: item.tshirt_id, quantity: item.quantity, color: item.color ?? null })))

    handleError(insertError)
  }

  private async syncCapItems(comboId: string, items: { cap_id: string; quantity: number }[]): Promise<void> {
    const supabase = await createClient()

    const { error: deleteError } = await supabase.from(CAP_ITEMS_TABLE).delete().eq('combo_id', comboId)
    handleError(deleteError)

    if (items.length === 0) return

    const { error: insertError } = await supabase
      .from(CAP_ITEMS_TABLE)
      .insert(items.map((item) => ({ combo_id: comboId, cap_id: item.cap_id, quantity: item.quantity })))

    handleError(insertError)
  }

  // Reemplaza por completo las tallas habilitadas de un Combo (delete-then-
  // insert) — mismo patrón que syncJunction, sin columna "otherColumn"
  // porque el valor en sí (`size`) ya es el dato, no un id.
  private async syncSizes(comboId: string, sizes: Size[]): Promise<void> {
    const supabase = await createClient()

    const { error: deleteError } = await supabase.from(SIZES_TABLE).delete().eq('combo_id', comboId)
    handleError(deleteError)

    if (sizes.length === 0) return

    const { error: insertError } = await supabase
      .from(SIZES_TABLE)
      .insert(sizes.map((size) => ({ combo_id: comboId, size })))

    handleError(insertError)
  }

  async getCombosPage(filters: CombosPageFilters, params: CombosPageParams): Promise<CombosPageResult> {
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

    const { data, error, count } = await query
      .order(filters.orderBy === 'display_order' ? 'display_order' : 'created_at', {
        ascending: filters.orderBy === 'display_order',
      })
      .range(from, to)

    handleError(error)

    return { items: ((data ?? []) as unknown as RawComboRow[]).map(mapComboRow), total: count ?? 0 }
  }

  async getComboById(id: string): Promise<Combo | null> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(SELECT_COLUMNS)
      .eq('id', id)
      .maybeSingle()

    handleError(error)

    return data ? mapComboRow(data as unknown as RawComboRow) : null
  }

  async getComboBySlug(slug: string, onlyPublic: boolean): Promise<Combo | null> {
    const supabase = await createClient()

    let query = supabase.from(TABLE).select(SELECT_COLUMNS).eq('slug', slug)
    if (onlyPublic) query = query.eq('is_visible', true)

    const { data, error } = await query.maybeSingle()

    handleError(error)

    return data ? mapComboRow(data as unknown as RawComboRow) : null
  }

  async slugExists(slug: string, excludeId?: string): Promise<boolean> {
    const supabase = await createClient()
    let query = supabase.from(TABLE).select('id').eq('slug', slug).limit(1)

    if (excludeId) query = query.neq('id', excludeId)

    const { data, error } = await query

    handleError(error)

    return (data?.length ?? 0) > 0
  }

  async createCombo(combo: ComboInsert): Promise<Combo> {
    const { category_ids, tag_ids, tshirt_items, cap_items, sizes, ...rest } = combo
    const supabase = await createClient()

    const { data, error } = await supabase
      .from(TABLE)
      .insert(rest)
      .select('id')
      .single()

    // Red de seguridad (nunca la validación principal, ver name en
    // admin_combos_actions.ts/ComboForm.tsx): si por cualquier motivo llega
    // hasta acá un valor NULL para una columna NOT NULL de `combo` (23502 =
    // not_null_violation), se traduce a un mensaje legible en vez de dejar
    // pasar el texto crudo de Postgres ("null value in column ... violates
    // not-null constraint") hasta el admin.
    if (error?.code === '23502') {
      throw new AppError(
        error.message.includes('"name"')
          ? 'No se pudo crear el combo porque falta el nombre. Verifica los datos e inténtalo nuevamente.'
          : 'No se pudo crear el combo porque faltan datos obligatorios. Verifica los datos e inténtalo nuevamente.',
        'COMBO_MISSING_REQUIRED_FIELD'
      )
    }
    handleError(error)

    const newId = (data as { id: string }).id
    await this.syncCategories(newId, category_ids)
    await this.syncTags(newId, tag_ids ?? [])
    await this.syncTshirtItems(newId, tshirt_items)
    await this.syncCapItems(newId, cap_items)
    await this.syncSizes(newId, sizes)

    const created = await this.getComboById(newId)
    return created as Combo
  }

  async updateCombo(id: string, updates: ComboUpdate): Promise<Combo> {
    const { category_ids, tag_ids, tshirt_items, cap_items, sizes, ...rest } = updates
    const supabase = await createClient()

    if (Object.keys(rest).length > 0) {
      const { error } = await supabase.from(TABLE).update(rest).eq('id', id)
      handleError(error)
    }

    if (category_ids) await this.syncCategories(id, category_ids)
    if (tag_ids !== undefined) await this.syncTags(id, tag_ids)
    if (tshirt_items !== undefined) await this.syncTshirtItems(id, tshirt_items)
    if (cap_items !== undefined) await this.syncCapItems(id, cap_items)
    if (sizes !== undefined) await this.syncSizes(id, sizes)

    const updated = await this.getComboById(id)
    return updated as Combo
  }

  // Sin borrado manual de combo_images/combo_categories/combo_tags/
  // combo_tshirt_items/combo_cap_items antes del DELETE: todas tienen ON
  // DELETE CASCADE hacia combo (ver 20260829000000_combos.sql /
  // 20260830000000_combo_gender_categories_tags.sql). Los objetos de
  // Storage sí se limpian aparte (ver deleteComboAction).
  async deleteCombo(id: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase.from(TABLE).delete().eq('id', id)

    handleError(error)
  }

  async addImage(comboId: string, url: string, sequence: number): Promise<ComboImage> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .insert({ combo_id: comboId, url, sequence })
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

  async getImagesByComboId(comboId: string): Promise<ComboImage[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .select('id, combo_id, url, sequence')
      .eq('combo_id', comboId)
      .order('sequence', { ascending: true })

    handleError(error)

    return data ?? []
  }

  async updateImageSequence(imageId: string, sequence: number): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase.from(IMAGE_TABLE).update({ sequence }).eq('id', imageId)

    handleError(error)
  }
}
