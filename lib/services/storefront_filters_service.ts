import { getCategoriesForGender, getCategories } from '@/lib/services/categories_service'
import { getTagsByCategoryForGender, getTags, getAllCategoryTagIds } from '@/lib/services/tags_service'
import { getGenders } from '@/lib/services/genders_service'
import type { Category, Gender, Tag } from '@/types/database'

export type GenderFilterData = {
  categories: Category[]
  tags: Tag[]
  tagsByCategorySlug: Record<string, Tag[]>
}

// Datos para los chips de colección/etiqueta de un género (CategoryFilterBar)
// — extraído de la lógica que antes se repetía igual en /hombre, /mujer,
// /ninos y /unisex. `tags` (lista plana) se deriva acá del mismo
// tagsByCategoryId ya resuelto (unión de todos sus valores, mismo criterio
// que tags_service.getTagsForGender) en vez de volver a llamar a
// getTagsByCategoryForGender una segunda vez para lo mismo.
export async function getGenderFilterData(genderSlug: string): Promise<GenderFilterData> {
  const [categories, tagsByCategoryId] = await Promise.all([
    getCategoriesForGender(genderSlug),
    getTagsByCategoryForGender(genderSlug),
  ])

  const tagsByCategorySlug: Record<string, Tag[]> = {}
  for (const category of categories) {
    tagsByCategorySlug[category.slug] = tagsByCategoryId.get(category.id) ?? []
  }

  const uniqueTags = new Map<string, Tag>()
  for (const tags of tagsByCategoryId.values()) {
    for (const tag of tags) uniqueTags.set(tag.id, tag)
  }
  const tags = Array.from(uniqueTags.values()).sort((a, b) => a.display_order - b.display_order)

  return { categories, tags, tagsByCategorySlug }
}

export type AllGendersFilterData = {
  genders: Gender[]
  categoriesByGenderSlug: Record<string, Category[]>
  tagsByCategorySlugByGenderSlug: Record<string, Record<string, Tag[]>>
}

// Mismos datos que getGenderFilterData, pero para los 3 niveles (género ->
// colección -> etiqueta) que necesita /buscar: a diferencia de /hombre,
// /mujer, /ninos, /unisex (género fijo por ruta), ahí el género también es
// un filtro más, así que hace falta precargar las colecciones/etiquetas de
// TODOS los géneros para poder cambiar de género sin otro round-trip al
// servidor (mismo patrón "todo precargado, filtro 100% client-side hasta
// pulsar Filtrar" que ya usa CategoryFilterBar).
export async function getAllGendersFilterData(): Promise<AllGendersFilterData> {
  const genders = await getGenders()
  const perGender = await Promise.all(genders.map((gender) => getGenderFilterData(gender.slug)))

  const categoriesByGenderSlug: Record<string, Category[]> = {}
  const tagsByCategorySlugByGenderSlug: Record<string, Record<string, Tag[]>> = {}

  genders.forEach((gender, index) => {
    categoriesByGenderSlug[gender.slug] = perGender[index].categories
    tagsByCategorySlugByGenderSlug[gender.slug] = perGender[index].tagsByCategorySlug
  })

  return { genders, categoriesByGenderSlug, tagsByCategorySlugByGenderSlug }
}

// Nivel de género para CategoryFilterBar (ver /gorras, /combos): a
// diferencia de /hombre|/mujer|/ninos|/unisex, ni Gorras ni Combos tienen
// rutas fijas por género — es una única página, y gender_id es una FK
// obligatoria real que vale la pena dejar filtrar. A diferencia de
// camisetas, la colección/etiqueta de una gorra/combo NO depende del
// género (no hay equivalente a tshirt_genders): las mismas colecciones/
// etiquetas de `categories`/`tags` se repiten para cada género, así
// CategoryFilterBar puede combinar género + colección + etiqueta como
// filtros independientes (AND entre dimensiones) sin que elegir un género
// oculte colecciones que sí tienen productos de ese tipo.
export type FlatProductFilterData = {
  categories: Category[]
  tags: Tag[]
  tagsByCategorySlug: Record<string, Tag[]>
  genders: Gender[]
  categoriesByGenderSlug: Record<string, Category[]>
  tagsByCategorySlugByGenderSlug: Record<string, Record<string, Tag[]>>
}

export type CapFilterData = FlatProductFilterData

// Datos para los chips de colección/etiqueta/género de /gorras o /combos
// (única página pública de cada uno, sin rutas por género): a diferencia de
// getGenderFilterData/getAllGendersFilterData (que acotan a colecciones con
// >= 1 camiseta VISIBLE de ese género), acá no hay una función equivalente
// "colecciones con gorra/combo visible" todavía, así que se listan
// directamente las colecciones/etiquetas activas compatibles con ese tipo
// de producto (product_types incluye 'cap'/'combo' — ver
// 20260831010000_category_tag_product_types_multi.sql, que reemplaza al
// antiguo 'both': una colección de "camisetas y gorras" ahora tiene ambos
// valores en el array, así que .includes(productType) ya la captura sin
// necesitar ningún caso especial) — mismo criterio de "activa" que ya
// aplica getCategories/getTags, sin depender del catálogo de ese producto
// en sí. Compartida entre getCapFilterData/getComboFilterData para no
// repetir la misma construcción dos veces.
async function getFlatProductFilterData(productType: 'cap' | 'combo'): Promise<FlatProductFilterData> {
  const [allCategories, allTags, categoryIdsByTag, genders] = await Promise.all([
    getCategories(),
    getTags(),
    getAllCategoryTagIds(),
    getGenders(),
  ])

  const categories = allCategories.filter((category) => category.active && category.product_types.includes(productType))
  const tags = allTags.filter((tag) => tag.active && tag.product_types.includes(productType))

  const categorySlugById = new Map(categories.map((category) => [category.id, category.slug]))

  const tagsByCategorySlug: Record<string, Tag[]> = {}
  for (const category of categories) tagsByCategorySlug[category.slug] = []

  for (const tag of tags) {
    const categoryIds = categoryIdsByTag[tag.id] ?? []
    for (const categoryId of categoryIds) {
      const slug = categorySlugById.get(categoryId)
      if (!slug) continue
      tagsByCategorySlug[slug] = [...tagsByCategorySlug[slug], tag]
    }
  }

  const categoriesByGenderSlug: Record<string, Category[]> = {}
  const tagsByCategorySlugByGenderSlug: Record<string, Record<string, Tag[]>> = {}
  for (const gender of genders) {
    categoriesByGenderSlug[gender.slug] = categories
    tagsByCategorySlugByGenderSlug[gender.slug] = tagsByCategorySlug
  }

  return { categories, tags, tagsByCategorySlug, genders, categoriesByGenderSlug, tagsByCategorySlugByGenderSlug }
}

export async function getCapFilterData(): Promise<CapFilterData> {
  return getFlatProductFilterData('cap')
}

export type ComboFilterData = FlatProductFilterData

export async function getComboFilterData(): Promise<ComboFilterData> {
  return getFlatProductFilterData('combo')
}
