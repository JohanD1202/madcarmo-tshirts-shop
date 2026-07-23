import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import type { Category } from '@/types/database'

export async function getCategories(): Promise<Category[]> {
  const supabase = await createClient()
  const { data, error } = await supabase
    .from('categories')
    .select('id, name, slug')
    .order('name', { ascending: true })

  handleError(error)

  return data ?? []
}
