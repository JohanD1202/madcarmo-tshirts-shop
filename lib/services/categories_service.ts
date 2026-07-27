import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import { slugify, ensureUniqueSlug } from '@/lib/utils/slugify'
import type { Category, CategoryInsert, CategoryUpdate } from '@/types/database'

const COLUMNS = 'id, name, slug, active, meta_title, meta_description, display_order, created_at, updated_at'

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
    .from('tshirt')
    .select('id', { count: 'exact', head: true })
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

export async function createCategory(input: CategoryInsert): Promise<Category> {
  const supabase = await createClient()
  const slug = await generateUniqueCategorySlug(input.slug?.trim() || input.name)

  const { data, error } = await supabase
    .from('categories')
    .insert({
      name: input.name,
      slug,
      meta_title: input.meta_title ?? null,
      meta_description: input.meta_description ?? null,
      display_order: input.display_order ?? 0,
    })
    .select(COLUMNS)
    .single()

  handleError(error)

  return data as Category
}

export async function updateCategory(id: string, updates: CategoryUpdate): Promise<Category> {
  const supabase = await createClient()
  const payload: CategoryUpdate = { ...updates }

  if (updates.slug) {
    payload.slug = await generateUniqueCategorySlug(updates.slug, id)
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
