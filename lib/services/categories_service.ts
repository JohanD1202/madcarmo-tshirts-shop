import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import { generateCategorySeoText } from '@/lib/seo/seo_generator'
import { getGenderId } from '@/lib/services/genders_service'
import type { Category, CategoryInsert, CategoryUpdate } from '@/types/database'

const COLUMNS = 'id, name, slug, active, meta_title, meta_description, seo_auto, display_order, created_at, updated_at'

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

// Trae cada categoría junto a su cantidad de camisetas asociadas, para la
// tabla de administración (habilita/bloquea el botón de eliminar). Se
// resuelve con una query de conteo por categoría en vez de un embed
// PostgREST: el catálogo de categorías es pequeño (decenas, no cientos) y
// esto no depende de que exista una FK declarada tshirt.category_id ->
// categories.id en el esquema vivo (drift, nunca versionado).
export async function getCategoriesWithCounts(): Promise<Category[]> {
  const categories = await getCategories()

  const counts = await Promise.all(
    categories.map((category) => countTshirtsInCategory(category.id))
  )

  return categories.map((category, index) => ({ ...category, tshirt_count: counts[index] }))
}

// Ids de categorías con al menos una camiseta visible de género `genderId`
// dentro de una categoría activa. Camino: tshirt_genders (filtra por género)
// -> tshirt (filtra por visibilidad) -> tshirt_categories + categories
// (filtra por categoría activa). Tres queries secuenciales en vez de un
// embed PostgREST profundamente anidado (tshirt_genders -> tshirt ->
// tshirt_categories -> categories), más legible y sin depender de los
// filtros dotted-path multi-nivel de PostgREST sobre relaciones anidadas.
async function getCategoryIdsWithVisibleTshirts(genderId: string): Promise<Set<string>> {
  const supabase = await createClient()

  const { data: genderRows, error: genderError } = await supabase
    .from('tshirt_genders')
    .select('tshirt_id')
    .eq('gender_id', genderId)

  handleError(genderError)

  const genderTshirtIds = (genderRows ?? []).map((row) => row.tshirt_id as string)
  if (genderTshirtIds.length === 0) return new Set()

  const { data: visibleRows, error: visibleError } = await supabase
    .from('tshirt')
    .select('id')
    .eq('is_visible', true)
    .in('id', genderTshirtIds)

  handleError(visibleError)

  const visibleIds = (visibleRows ?? []).map((row) => row.id as string)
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

  const { data, error } = await supabase
    .from('categories')
    .insert({
      name: input.name,
      slug,
      meta_title: seo.metaTitle,
      meta_description: seo.metaDescription,
      seo_auto: true,
      display_order: input.display_order ?? 0,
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

// Usado exclusivamente por el panel "Modificar SEO". `seoAuto: true`
// regenera todo desde el nombre vigente (y reactiva el modo automático);
// `seoAuto: false` guarda tal cual lo que el admin escribió y apaga el modo
// automático para que updateCategory no lo vuelva a sobrescribir.
export async function updateCategorySeo(id: string, input: CategorySeoInput): Promise<Category> {
  if (input.seoAuto) {
    const current = await getCategory(id)
    if (!current) throw new AppError('La categoría ya no existe', 'CATEGORY_NOT_FOUND')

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
// asociadas: se bloquea y se explica el motivo en vez de huerfanar
// productos o dejar category_id apuntando a una fila inexistente.
export async function deleteCategory(id: string): Promise<void> {
  const category = await getCategory(id)
  if (!category) return

  const count = await countTshirtsInCategory(id)
  if (count > 0) {
    throw new AppError(
      `No se puede eliminar "${category.name}": tiene ${count} camiseta${count === 1 ? '' : 's'} asociada${count === 1 ? '' : 's'}. Reasigna o elimina esas camisetas primero.`,
      'CATEGORY_HAS_TSHIRTS'
    )
  }

  const supabase = await createClient()
  const { error } = await supabase.from('categories').delete().eq('id', id)

  handleError(error)
}
