import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { handleError, AppError } from '@/lib/errors/app_error'
import type { Gender } from '@/types/database'

// Fuente de verdad para labels/orden/ids de género (análogo a getCategories()).
// Reemplaza el antiguo GENDER_OPTIONS hardcodeado: género ahora es una tabla.
export async function getGenders(): Promise<Gender[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('genders')
    .select('id, slug, name, display_order')
    .order('display_order', { ascending: true })

  handleError(error)

  return data ?? []
}

// Resuelve el id de un género a partir de su slug fijo (hombre/mujer/niños/
// unisex). Cacheado por request: las 4 rutas de género y sus generateMetadata
// lo llaman más de una vez por request con el mismo slug.
export const getGenderId = cache(async (slug: string): Promise<string> => {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('genders')
    .select('id')
    .eq('slug', slug)
    .maybeSingle()

  handleError(error)
  if (!data) throw new AppError(`El género "${slug}" no existe`, 'GENDER_NOT_FOUND')

  return data.id
})

// Ids de camisetas visibles con género `genderId`. Extraído de la lógica que
// ya usaba categories_service.ts::getCategoryIdsWithVisibleTshirts (los dos
// primeros pasos: filtrar por género, luego por visibilidad) para
// reutilizarla también desde tags_service.ts — es lógica pura de
// género+visibilidad, sin dependencia de categorías ni de tags. Cacheada por
// request (mismo criterio que getGenderId): el layout raíz (header nav, ver
// header_nav_service.ts) y la página de cada género (storefront_filters_
// service.ts) la resuelven para el MISMO genderId dentro del mismo request.
export const getVisibleTshirtIdsForGender = cache(async (genderId: string): Promise<string[]> => {
  const supabase = await createClient()

  const { data: genderRows, error: genderError } = await supabase
    .from('tshirt_genders')
    .select('tshirt_id')
    .eq('gender_id', genderId)

  handleError(genderError)

  const genderTshirtIds = (genderRows ?? []).map((row) => row.tshirt_id as string)
  if (genderTshirtIds.length === 0) return []

  const { data: visibleRows, error: visibleError } = await supabase
    .from('tshirt')
    .select('id')
    .eq('is_visible', true)
    .in('id', genderTshirtIds)

  handleError(visibleError)

  return (visibleRows ?? []).map((row) => row.id as string)
})
