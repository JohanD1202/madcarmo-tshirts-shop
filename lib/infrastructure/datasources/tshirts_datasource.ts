import { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from "@/types/database"

export type TshirtVisibilityFilter = 'all' | 'visible' | 'hidden'

// Filtro "Bajo pedido" del buscador de Admin: 'all' no filtra; 'yes'/'no'
// restringen a made_to_order = true/false. Columna directa de `tshirt`, se
// aplica igual que `visibility` (sin resolver ids en la capa de servicio).
export type TshirtMadeToOrderFilter = 'all' | 'yes' | 'no'

export type TshirtsPageFilters = {
  // Matchea `name` O `reference` (ej. "MDC-0042") — ver
  // buildNameOrReferenceFilter en tshirts_datasource_impl.ts.
  search?: string
  // Ids de categorías/géneros/etiquetas (many-to-many vía tshirt_categories/
  // tshirt_genders/tshirt_tags): coincide si la camiseta tiene AL MENOS UNA
  // de las categorías/géneros/etiquetas listados dentro de cada dimensión
  // (OR), combinado con AND entre dimensiones (ej. categoryIds AND tagIds).
  categoryIds?: string[]
  genderIds?: string[]
  tagIds?: string[]
  visibility?: TshirtVisibilityFilter
  // 'yes'/'no' -> .eq('made_to_order', true/false). 'all'/undefined no filtra.
  madeToOrder?: TshirtMadeToOrderFilter
  // Restringe a is_visible = true Y al menos una categoría activa (uso storefront).
  onlyPublic?: boolean
  // Restringe el resultado a este conjunto de ids (ej. filtro "en Sale",
  // resuelto en la capa de servicio a partir de promotions_service).
  ids?: string[]
  // Criterio de orden de getTshirtsPage. Default 'created_at' (comportamiento
  // histórico, usado por la home). El admin (getAdminTshirtsPage) pasa
  // 'display_order' para reflejar el orden manual (ver
  // lib/services/tshirts_service.ts).
  orderBy?: 'created_at' | 'display_order'
}

export type TshirtsPageParams = {
  page: number
  pageSize: number
}

export type TshirtsPageResult = {
  items: Tshirt[]
  total: number
}

// Fila liviana (sin joins de imagen/variantes) usada para calcular el orden
// por promoción sobre todo el conjunto filtrado antes de paginar — ver
// tshirts_service.getSortedPublicTshirtsPage.
export type TshirtRankingRow = {
  id: string
  price: number
  categoryIds: string[]
  tagIds: string[]
  genderIds: string[]
  createdAt: string
  displayOrder: number
}

export interface TshirtsDatasource {
  getAllTshirts(): Promise<Tshirt[]>
  getTshirtsPage(filters: TshirtsPageFilters, params: TshirtsPageParams): Promise<TshirtsPageResult>
  getTshirtRankingRows(filters: TshirtsPageFilters): Promise<TshirtRankingRow[]>
  getTshirtsByIds(ids: string[]): Promise<Tshirt[]>
  // Títulos distintos (camisetas públicas) que matchean `query`, usados como
  // sugerencias del buscador — ver lib/services/search_service.ts.
  searchTitleSuggestions(query: string, limit: number): Promise<string[]>
  getTshirtById(id: string): Promise<Tshirt | null>
  getTshirtBySlug(slug: string, onlyPublic: boolean): Promise<Tshirt | null>
  slugExists(slug: string, excludeId?: string): Promise<boolean>
  createTshirt(product: TshirtInsert): Promise<Tshirt>
  updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt>
  deleteTshirt(id: string): Promise<void>

  addImage(tshirtId: string, url: string, sequence: number): Promise<TshirtImage>
  deleteImage(imageId: string): Promise<void>
  deleteImages(imageIds: string[]): Promise<void>
  getImagesByTshirtId(tshirtId: string): Promise<TshirtImage[]>
  updateImageSequence(imageId: string, sequence: number): Promise<void>

  addVariant(variant: TshirtVariantInsert): Promise<TshirtVariant>
  addVariants(variants: TshirtVariantInsert[]): Promise<TshirtVariant[]>
  updateVariant(id: string, updates: Partial<Pick<TshirtVariant, 'available'>>): Promise<TshirtVariant>
  deleteVariant(id: string): Promise<void>
  deleteVariants(ids: string[]): Promise<void>
}
