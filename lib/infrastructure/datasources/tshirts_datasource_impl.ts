import { createClient } from '@/lib/supabase/server'
import type { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from '@/types/database'
import { handleError } from '@/lib/errors/app_error'
import type { TshirtsDatasource } from './tshirts_datasource'

const TABLE = 'tshirt'
const IMAGE_TABLE = 'image'
const VARIANTS_TABLE = 'tshirt_variants'

export class TshirtsDatasourceImpl implements TshirtsDatasource {

  async getAllTshirts(): Promise<Tshirt[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(TABLE)
      .select(`
        *,
        image (id, tshirt_id, url, sequence),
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
        image (id, tshirt_id, url, sequence),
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

  async updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt> {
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

  async addImage(tshirtId: string, url: string, sequence: number): Promise<TshirtImage> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .insert({ tshirt_id: tshirtId, url, sequence })
      .select()
      .single()

    handleError(error)

    return data
  }

  async deleteImage(imageId: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(IMAGE_TABLE)
      .delete()
      .eq('id', imageId)

    handleError(error)
  }

  async getImagesByTshirtId(tshirtId: string): Promise<TshirtImage[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(IMAGE_TABLE)
      .select('id, tshirt_id, url, sequence')
      .eq('tshirt_id', tshirtId)
      .order('sequence', { ascending: true })

    handleError(error)

    return data ?? []
  }

  async updateImageSequence(imageId: string, sequence: number): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(IMAGE_TABLE)
      .update({ sequence })
      .eq('id', imageId)

    handleError(error)
  }

  async addVariant(variant: TshirtVariantInsert): Promise<TshirtVariant> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(VARIANTS_TABLE)
      .insert(variant)
      .select()
      .single()

    handleError(error)

    return data
  }

  async addVariants(variants: TshirtVariantInsert[]): Promise<TshirtVariant[]> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(VARIANTS_TABLE)
      .insert(variants)
      .select()

    handleError(error)

    return data ?? []
  }

  async updateVariant(id: string, updates: Partial<Pick<TshirtVariant, 'available'>>): Promise<TshirtVariant> {
    const supabase = await createClient()
    const { data, error } = await supabase
      .from(VARIANTS_TABLE)
      .update(updates)
      .eq('id', id)
      .select()
      .single()

    handleError(error)

    return data
  }

  async deleteVariant(id: string): Promise<void> {
    const supabase = await createClient()
    const { error } = await supabase
      .from(VARIANTS_TABLE)
      .delete()
      .eq('id', id)

    handleError(error)
  }
}
