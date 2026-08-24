import type { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from '@/types/database'
import type { TshirtsPageFilters, TshirtsPageParams, TshirtsPageResult, TshirtRankingRow } from '@/lib/infrastructure/datasources/tshirts_datasource'

export interface TshirtsRepository {
  getTshirts(): Promise<Tshirt[]>
  getTshirtsPage(filters: TshirtsPageFilters, params: TshirtsPageParams): Promise<TshirtsPageResult>
  getTshirtRankingRows(filters: TshirtsPageFilters): Promise<TshirtRankingRow[]>
  getTshirtsByIds(ids: string[]): Promise<Tshirt[]>
  searchTitleSuggestions(query: string, limit: number): Promise<string[]>
  getTshirt(id: string): Promise<Tshirt | null>
  getTshirtBySlug(slug: string, onlyPublic: boolean): Promise<Tshirt | null>
  slugExists(slug: string, excludeId?: string): Promise<boolean>
  createTshirt(product: TshirtInsert): Promise<Tshirt>
  updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt>
  deleteTshirt(id: string): Promise<void>

  addImage(tshirtId: string, url: string, sequence: number): Promise<TshirtImage>
  deleteImage(imageId: string): Promise<void>
  deleteImages(imageIds: string[]): Promise<void>
  setMainImage(tshirtId: string, imageId: string): Promise<void>

  addVariant(variant: TshirtVariantInsert): Promise<TshirtVariant>
  addVariants(variants: TshirtVariantInsert[]): Promise<TshirtVariant[]>
  updateVariant(id: string, updates: Partial<Pick<TshirtVariant, 'available'>>): Promise<TshirtVariant>
  deleteVariant(id: string): Promise<void>
  deleteVariants(ids: string[]): Promise<void>
}
