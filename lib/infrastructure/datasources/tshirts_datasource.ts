import { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from "@/types/database"

export interface TshirtsDatasource {
  getAllTshirts(): Promise<Tshirt[]>
  getTshirtById(id: string): Promise<Tshirt | null>
  createTshirt(product: TshirtInsert): Promise<Tshirt>
  updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt>
  deleteTshirt(id: string): Promise<void>

  addImage(tshirtId: string, url: string, sequence: number): Promise<TshirtImage>
  deleteImage(imageId: string): Promise<void>
  getImagesByTshirtId(tshirtId: string): Promise<TshirtImage[]>
  updateImageSequence(imageId: string, sequence: number): Promise<void>

  addVariant(variant: TshirtVariantInsert): Promise<TshirtVariant>
  addVariants(variants: TshirtVariantInsert[]): Promise<TshirtVariant[]>
  updateVariant(id: string, updates: Partial<Pick<TshirtVariant, 'available'>>): Promise<TshirtVariant>
  deleteVariant(id: string): Promise<void>
}
