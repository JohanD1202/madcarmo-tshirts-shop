import { getGenders } from '@/lib/services/genders_service'
import {
  getCategoriesForGender,
  getCategoriesWithVisibleCapsForGender,
  getCategoriesWithVisibleCombosForGender,
} from '@/lib/services/categories_service'
import type { ProductType } from '@/types/database'

export type HeaderNavCollection = { id: string; slug: string; name: string }
export type HeaderNavProductType = { type: ProductType; label: string; collections: HeaderNavCollection[] }
export type HeaderNavGender = { slug: string; name: string; productTypes: HeaderNavProductType[] }

// Único lugar que traduce ProductType -> label visible del dropdown. Orden
// fijo pedido por el negocio (Camisetas, Gorras, Combos) — `PRODUCT_TYPE_ORDER`
// controla ese orden, este Record solo el texto.
const PRODUCT_TYPE_LABELS: Record<ProductType, string> = {
  tshirt: 'Camisetas',
  cap: 'Gorras',
  combo: 'Combos',
}

const PRODUCT_TYPE_ORDER: ProductType[] = ['tshirt', 'cap', 'combo']

// Datos del dropdown del header (género -> tipo de producto -> colecciones),
// llamado desde app/layout.tsx en cada request.
//
// Un tipo de producto (Camisetas/Gorras/Combos) solo aparece bajo un género
// si tiene al menos una colección activa con producto visible de ese
// género — se reutiliza exactamente el mismo criterio "colección activa +
// producto visible" que ya resuelven las páginas públicas reales a las que
// apunta cada link (getCategoriesForGender para /hombre|/mujer|/ninos|
// /unisex, y sus equivalentes de gorra/combo para /gorras|/combos con
// ?genero=, ver categories_service.ts), así que nunca se construye un
// enlace "muerto" hacia una combinación sin resultados. Como toda colección
// exige >= 1 categoría para poder crearse (ver createCategory/createTag),
// "tiene colecciones" y "tiene productos visibles de ese tipo+género" son
// equivalentes acá: no hace falta una consulta de existencia aparte.
//
// Sin unstable_cache/'use cache' a propósito: el cliente Supabase
// server-side (lib/supabase/server.ts) siempre llama cookies() para leer la
// sesión, y Next 16 prohíbe usar cookies() dentro de un scope cacheado
// (error real durante `next build`: "used cookies() inside a function cached
// with unstable_cache()") — y como este servicio corre en el root layout,
// que envuelve TODAS las rutas (incluidas las dinámicas de admin/auth), no
// hay forma de envolverlo en caché sin un cliente Supabase separado que no
// dependa de cookies(). Se prioriza simplicidad y corrección sobre cachear
// un catálogo pequeño (géneros/colecciones) que cambia con poca frecuencia —
// recalcular en cada request es aceptable para este volumen.
export async function getHeaderNavData(): Promise<HeaderNavGender[]> {
  const genders = await getGenders()

  return Promise.all(
    genders.map(async (gender) => {
      const [tshirtCategories, capCategories, comboCategories] = await Promise.all([
        getCategoriesForGender(gender.slug),
        getCategoriesWithVisibleCapsForGender(gender.slug),
        getCategoriesWithVisibleCombosForGender(gender.slug),
      ])

      const categoriesByType: Record<ProductType, typeof tshirtCategories> = {
        tshirt: tshirtCategories,
        cap: capCategories,
        combo: comboCategories,
      }

      const productTypes: HeaderNavProductType[] = PRODUCT_TYPE_ORDER
        .filter((type) => categoriesByType[type].length > 0)
        .map((type) => ({
          type,
          label: PRODUCT_TYPE_LABELS[type],
          collections: categoriesByType[type].map((category) => ({
            id: category.id,
            slug: category.slug,
            name: category.name,
          })),
        }))

      return { slug: gender.slug, name: gender.name, productTypes }
    })
  )
}
