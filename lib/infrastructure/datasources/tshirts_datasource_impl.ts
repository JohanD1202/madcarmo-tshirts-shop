import { createClient } from '@/lib/supabase/server'
import type { Tshirt, TshirtInsert } from '@/types/database'
import { handleError } from '@/lib/errors/app_error'
import type { TshirtsDatasource } from './tshirts_datasource'

const TABLE = 'tshirt'

export class TshirtsDatasourceImpl implements TshirtsDatasource {

  async getAllTshirts(): Promise<Tshirt[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(`
        *,
        image (url, sequence),
        tshirt_variants (size, available)
        `
      )
    
      handleError(error)
    
    return data ?? []
  }

  async getTshirtById(id: string): Promise<Tshirt | null> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(`
        *,
        image (url, sequence),
        tshirt_variants (id, tshirt_id, color, size, available)`
      )
      .eq('id', id)
      .maybeSingle()
    
      handleError(error)
    
    return data
  }

  async createTshirt(tshirt: TshirtInsert): Promise<Tshirt> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .insert(tshirt)
      .select()
      .single()

      handleError(error)

    return data
  }

  async updateTshirt(id: string, updates: Partial<Tshirt>): Promise<Tshirt> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .update(updates)
      .eq('id', id)
      .select()
      .single()

      handleError(error)

    return data
  }

  async deleteTshirt(id: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(TABLE)
      .delete()
      .eq('id', id)

    handleError(error)
  }
}
