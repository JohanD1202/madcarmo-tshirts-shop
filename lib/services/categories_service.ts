import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { persistDisplayOrder, getNextDisplayOrder } from '@/lib/utils/reorder'
import { generateCategorySeoText } from '@/lib/seo/seo_generator'
import { getGenderId, getVisibleTshirtIdsForGender } from '@/lib/services/genders_service'
import type { Category, CategoryInsert, CategoryUpdate } from '@/types/database'

const COLUMNS = 'id, name, slug, active, product_type, meta_title, meta_description, seo_auto, display_order, created_at, updated_at'

// Input del panel "Modificar SEO" (ver components/admin/SeoEditor.tsx).
export type CategorySeoInput = {
  slug?: string
  metaTitle?: string
  metaDescription?: string
  seoAuto: boolean
}

// Usado por el admin para poblar selects (ej. TshirtForm): trae TODAS las
// categorías, activas o no, porque el admin debe poder seguir asignando o
// reasignando camisetas a una categoría desactivada.
export async function getCategories(): Promise<Category[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('categories')
    .select(COLUMNS)
    .order('display_order', { ascending: true })

  handleError(error)

  return data ?? []
}

export async function getCategory(id: string): Promise<Category | null> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('categories')
    .select(COLUMNS)
    .eq('id', id)
    .maybeSingle()

  handleError(error)

  return data
}

async function countTshirtsInCategory(categoryId: string): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('tshirt_categories')
    .select('tshirt_id', { count: 'exact', head: true })
    .eq('category_id', categoryId)

  handleError(error)

  return count ?? 0
}

// Mismo patrón que countTshirtsInCategory, sobre cap_categories (ver
// 20260828000003_cap_categories_and_tags.sql) — una colección puede tener
// camisetas Y gorras asociadas a la vez si su product_type es 'both'.
async function countCapsInCategory(categoryId: string): Promise<number> {
  const supabase = await createClient()
  const { count, error } = await supabase
    .from('cap_categories')
    .select('cap_id', { count: 'exact', head: true })
    .eq('category_id', categoryId)

  handleError(error)

  return count ?? 0
}

// Trae cada categoría junto a su cantidad de camisetas y gorras asociadas,
// para la tabla de administración (habilita/bloquea el botón de eliminar).
// Se resuelve con una query de conteo por categoría en vez de un embed
// PostgREST: el catálogo de categorías es pequeño (decenas, no cientos) y
// esto no depende de que exista una FK declarada tshirt.category_id ->
// categories.id en el esquema vivo (drift, nunca versionado).
export async function getCategoriesWithCounts(): Promise<Category[]> {
  const categories = await getCategories()

  const [tshirtCounts, capCounts] = await Promise.all([
    Promise.all(categories.map((category) => countTshirtsInCategory(category.id))),
    Promise.all(categories.map((category) => countCapsInCategory(category.id))),
  ])

  return categories.map((category, index) => ({
    ...category,
    tshirt_count: tshirtCounts[index],
    cap_count: capCounts[index],
  }))
}

// Ids de categorías con al menos una camiseta visible de género `genderId`
// dentro de una categoría activa. Camino: getVisibleTshirtIdsForGender
// (tshirt_genders -> tshirt, filtra por género + visibilidad, compartido con
// tags_service.ts) -> tshirt_categories + categories (filtra por categoría
// activa). Queries secuenciales en vez de un embed PostgREST profundamente
// anidado, más legible y sin depender de los filtros dotted-path multi-nivel
// de PostgREST sobre relaciones anidadas.
async function getCategoryIdsWithVisibleTshirts(genderId: string): Promise<Set<string>> {
  const supabase = await createClient()

  const visibleIds = await getVisibleTshirtIdsForGender(genderId)
  if (visibleIds.length === 0) return new Set()

  const { data: categoryRows, error: categoryError } = await supabase
    .from('tshirt_categories')
    .select('category_id, categories!inner(active)')
    .in('tshirt_id', visibleIds)
    .eq('categories.active', true)

  handleError(categoryError)

  const rows = (categoryRows ?? []) as unknown as { category_id: string }[]
  return new Set(rows.map((row) => row.category_id))
}

// Categorías activas que tienen al menos una camiseta visible para el género
// de slug `genderSlug`, calculado automáticamente a partir del catálogo (sin
// atributo manual de categoría-por-género). Se recalcula en cada llamada,
// así que agregar, eliminar, ocultar o cambiar los géneros de una camiseta
// —o desactivar una categoría— se refleja de inmediato, sin mantenimiento
// manual. `genderSlug` sigue siendo string (no un id) porque las 4 rutas de
// género siguen hardcodeadas por slug ('hombre', 'mujer', 'niños', 'unisex').
export async function getCategoriesForGender(genderSlug: string): Promise<Category[]> {
  const genderId = await getGenderId(genderSlug)

  const [categories, categoryIds] = await Promise.all([
    getCategories(),
    getCategoryIdsWithVisibleTshirts(genderId),
  ])

  return categories.filter((category) => category.active && categoryIds.has(category.id))
}

async function categorySlugExists(slug: string, excludeId?: string): Promise<boolean> {
  const supabase = await createClient()
  let query = supabase.from('categories').select('id').eq('slug', slug).limit(1)

  if (excludeId) query = query.neq('id', excludeId)

  const { data, error } = await query

  handleError(error)

  return (data?.length ?? 0) > 0
}

export async function generateUniqueCategorySlug(base: string, excludeId?: string): Promise<string> {
  return ensureUniqueSlug(slugify(base), (candidate) => categorySlugExists(candidate, excludeId))
}

// El SEO nunca se personaliza al crear (ver "Modo Automático" en los
// requisitos): slug/meta_title/meta_description siempre se generan desde
// `name` y quedan con seo_auto = true. Si el admin quiere SEO manual, lo
// hace después desde el panel "Modificar SEO" (ver updateCategorySeo).
export async function createCategory(input: CategoryInsert): Promise<Category> {
  const supabase = await createClient()
  const slug = await generateUniqueCategorySlug(input.name)
  const seo = generateCategorySeoText(input.name)
  const displayOrder = await getNextDisplayOrder(supabase, 'categories')

  const { data, error } = await supabase
    .from('categories')
    .insert({
      name: input.name,
      product_type: input.product_type,
      slug,
      meta_title: seo.metaTitle,
      meta_description: seo.metaDescription,
      seo_auto: true,
      display_order: displayOrder,
    })
    .select(COLUMNS)
    .single()

  handleError(error)

  return data as Category
}

// Actualización "general" (nombre, orden, activo). Si `name` cambia y la
// categoría sigue en seo_auto, regenera slug/meta_title/meta_description
// junto con el nombre — así el SEO nunca queda desactualizado mientras el
// admin no lo haya personalizado a mano.
export async function updateCategory(id: string, updates: CategoryUpdate): Promise<Category> {
  const supabase = await createClient()
  const payload: CategoryUpdate = { ...updates }

  if (updates.slug) {
    payload.slug = await generateUniqueCategorySlug(updates.slug, id)
  }

  if (updates.name) {
    const current = await getCategory(id)
    if (current?.seo_auto) {
      const seo = generateCategorySeoText(updates.name)
      payload.slug = await generateUniqueCategorySlug(updates.name, id)
      payload.meta_title = seo.metaTitle
      payload.meta_description = seo.metaDescription
    }
  }

  const { data, error } = await supabase
    .from('categories')
    .update(payload)
    .eq('id', id)
    .select(COLUMNS)
    .single()

  handleError(error)

  return data as Category
}

export async function setCategoryActive(id: string, active: boolean): Promise<Category> {
  return updateCategory(id, { active })
}

// Reordenamiento drag & drop desde /admin/categorias: reasigna display_order
// = 1..N según el orden recibido (ver lib/utils/reorder.ts).
export async function reorderCategories(orderedIds: string[]): Promise<void> {
  const supabase = await createClient()
  await persistDisplayOrder(supabase, 'categories', orderedIds)
}

// Usado exclusivamente por el panel "Modificar SEO". `seoAuto: true`
// regenera todo desde el nombre vigente (y reactiva el modo automático);
// `seoAuto: false` guarda tal cual lo que el admin escribió y apaga el modo
// automático para que updateCategory no lo vuelva a sobrescribir.
export async function updateCategorySeo(id: string, input: CategorySeoInput): Promise<Category> {
  if (input.seoAuto) {
    const current = await getCategory(id)
    if (!current) throw new AppError('La colección ya no existe', 'CATEGORY_NOT_FOUND')

    const seo = generateCategorySeoText(current.name)
    return updateCategory(id, {
      seo_auto: true,
      slug: current.name,
      meta_title: seo.metaTitle,
      meta_description: seo.metaDescription,
    })
  }

  const payload: CategoryUpdate = { seo_auto: false }
  if (input.slug !== undefined) payload.slug = input.slug
  if (input.metaTitle !== undefined) payload.meta_title = input.metaTitle.trim() || null
  if (input.metaDescription !== undefined) payload.meta_description = input.metaDescription.trim() || null

  return updateCategory(id, payload)
}

// No se permite un borrado físico si la categoría todavía tiene camisetas
// o gorras asociadas: se bloquea y se explica el motivo en vez de
// huerfanar productos o dejar category_id apuntando a una fila
// inexistente.
export async function deleteCategory(id: string): Promise<void> {
  const category = await getCategory(id)
  if (!category) return

  const [tshirtCount, capCount] = await Promise.all([countTshirtsInCategory(id), countCapsInCategory(id)])
  if (tshirtCount > 0 || capCount > 0) {
    const parts: string[] = []
    if (tshirtCount > 0) parts.push(`${tshirtCount} camiseta${tshirtCount === 1 ? '' : 's'}`)
    if (capCount > 0) parts.push(`${capCount} gorra${capCount === 1 ? '' : 's'}`)
    throw new AppError(
      `No se puede eliminar "${category.name}": tiene ${parts.join(' y ')} asociada(s). Reasigna o elimina esos productos primero.`,
      'CATEGORY_HAS_PRODUCTS'
    )
  }

  const supabase = await createClient()
  const { error } = await supabase.from('categories').delete().eq('id', id)

  handleError(error)
}
