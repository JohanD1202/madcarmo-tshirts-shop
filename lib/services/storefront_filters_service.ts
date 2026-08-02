import { getCategoriesForGender } from '@/lib/services/categories_service'
import { getTagsForGender, getTagsByCategoryForGender } from '@/lib/services/tags_service'
import { getGenders } from '@/lib/services/genders_service'
import type { Category, Gender, Tag } from '@/types/database'

export type GenderFilterData = {
  categories: Category[]
  tags: Tag[]
  tagsByCategorySlug: Record<string, Tag[]>
}

// Datos para los chips de colección/etiqueta de un género (CategoryFilterBar)
// — extraído de la lógica que antes se repetía igual en /hombre, /mujer,
// /ninos y /unisex.
export async function getGenderFilterData(genderSlug: string): Promise<GenderFilterData> {
  const [categories, tags, tagsByCategoryId] = await Promise.all([
    getCategoriesForGender(genderSlug),
    getTagsForGender(genderSlug),
    getTagsByCategoryForGender(genderSlug),
  ])

  const tagsByCategorySlug: Record<string, Tag[]> = {}
  for (const category of categories) {
    tagsByCategorySlug[category.slug] = tagsByCategoryId.get(category.id) ?? []
  }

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
