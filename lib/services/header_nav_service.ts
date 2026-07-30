import { getGenders } from '@/lib/services/genders_service'
import { getCategoriesForGender } from '@/lib/services/categories_service'
import { getTagsByCategoryForGender } from '@/lib/services/tags_service'

export type HeaderNavTag = { id: string; slug: string; name: string }
export type HeaderNavCategory = { id: string; slug: string; name: string; tags: HeaderNavTag[] }
export type HeaderNavGender = { slug: string; name: string; categories: HeaderNavCategory[] }

// Datos del dropdown del header (género -> categorías -> etiquetas), llamado
// desde app/layout.tsx en cada request.
//
// Sin unstable_cache/'use cache' a propósito: el cliente Supabase
// server-side (lib/supabase/server.ts) siempre llama cookies() para leer la
// sesión, y Next 16 prohíbe usar cookies() dentro de un scope cacheado
// (error real durante `next build`: "used cookies() inside a function cached
// with unstable_cache()") — y como este servicio corre en el root layout,
// que envuelve TODAS las rutas (incluidas las dinámicas de admin/auth), no
// hay forma de envolverlo en caché sin un cliente Supabase separado que no
// dependa de cookies(). Se prioriza simplicidad y corrección sobre cachear
// un catálogo pequeño (géneros/categorías/tags) que cambia con poca
// frecuencia — recalcular en cada request es aceptable para este volumen.
export async function getHeaderNavData(): Promise<HeaderNavGender[]> {
  const genders = await getGenders()

  return Promise.all(
    genders.map(async (gender) => {
      const [categories, tagsByCategory] = await Promise.all([
        getCategoriesForGender(gender.slug),
        getTagsByCategoryForGender(gender.slug),
      ])

      return {
        slug: gender.slug,
        name: gender.name,
        categories: categories.map((category) => ({
          id: category.id,
          slug: category.slug,
          name: category.name,
          tags: (tagsByCategory.get(category.id) ?? []).map((tag) => ({
            id: tag.id,
            slug: tag.slug,
            name: tag.name,
          })),
        })),
      }
    })
  )
}
