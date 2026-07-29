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
