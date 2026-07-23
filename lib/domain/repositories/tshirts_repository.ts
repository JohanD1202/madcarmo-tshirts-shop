import type { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from '@/types/database'

export interface TshirtsRepository {
  getTshirts(): Promise<Tshirt[]>
  getTshirt(id: string): Promise<Tshirt | null>
  createTshirt(product: TshirtInsert): Promise<Tshirt>
  updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt>
  deleteTshirt(id: string): Promise<void>

  addImage(tshirtId: string, url: string, sequence: number): Promise<TshirtImage>
  deleteImage(imageId: string): Promise<void>
  setMainImage(tshirtId: string, imageId: string): Promise<void>

  addVariant(variant: TshirtVariantInsert): Promise<TshirtVariant>
  addVariants(variants: TshirtVariantInsert[]): Promise<TshirtVariant[]>
  updateVariant(id: string, updates: Partial<Pick<TshirtVariant, 'available'>>): Promise<TshirtVariant>
  deleteVariant(id: string): Promise<void>
}
