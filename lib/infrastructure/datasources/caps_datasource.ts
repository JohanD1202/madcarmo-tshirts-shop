import { Cap, CapImage, CapInsert, CapUpdate, CapVariant, CapVariantInsert } from '@/types/database'

export type CapVisibilityFilter = 'all' | 'visible' | 'hidden'

// Filtro "Bajo pedido" del buscador de Admin de Gorras — mismo contrato que
// TshirtMadeToOrderFilter (columna directa `cap.made_to_order`).
export type CapMadeToOrderFilter = 'all' | 'yes' | 'no'

// Mismo contrato que TshirtsPageFilters (ver tshirts_datasource.ts).
// categoryIds/tagIds filtran vía cap_categories/cap_tags (ver
// 20260828000003_cap_categories_and_tags.sql), mismo criterio OR dentro de
// cada dimensión que su equivalente de camisetas. `gender` es singular (un
// único id, no un array) porque cap.gender_id es una FK obligatoria de
// uno-a-uno, a diferencia de tshirt (many-to-many vía tshirt_genders) — el
// filtro admin sigue aceptando varios ids a la vez (OR), por eso
// `genderIds` sigue siendo un array acá.
export type CapsPageFilters = {
  search?: string
  genderIds?: string[]
  categoryIds?: string[]
  tagIds?: string[]
  visibility?: CapVisibilityFilter
  // 'yes'/'no' -> .eq('made_to_order', true/false). 'all'/undefined no filtra.
  madeToOrder?: CapMadeToOrderFilter
  // Restringe a is_visible = true (uso storefront).
  onlyPublic?: boolean
  ids?: string[]
  // Igual que TshirtsPageFilters.orderBy: 'created_at' (default histórico) o
  // 'display_order' (admin, ver getAdminCapsPage en caps_service.ts).
  orderBy?: 'created_at' | 'display_order'
}

export type CapsPageParams = {
  page: number
  pageSize: number
}

export type CapsPageResult = {
  items: Cap[]
  total: number
}

export interface CapsDatasource {
  getAllCaps(): Promise<Cap[]>
  getCapsPage(filters: CapsPageFilters, params: CapsPageParams): Promise<CapsPageResult>
  getCapById(id: string): Promise<Cap | null>
  getCapBySlug(slug: string, onlyPublic: boolean): Promise<Cap | null>
  slugExists(slug: string, excludeId?: string): Promise<boolean>
  createCap(cap: CapInsert): Promise<Cap>
  updateCap(id: string, updates: CapUpdate): Promise<Cap>
  deleteCap(id: string): Promise<void>

  addImage(capId: string, url: string, sequence: number): Promise<CapImage>
  deleteImage(imageId: string): Promise<void>
  getImagesByCapId(capId: string): Promise<CapImage[]>
  updateImageSequence(imageId: string, sequence: number): Promise<void>

  // Sin update/delete de variante expuestos: Gorras solo tiene la talla
  // universal 'U', creada una única vez por createCap (ver caps_service.ts)
  // y nunca gestionada desde la UI — a diferencia de tshirt_variants, que sí
  // necesita CRUD propio por color+talla.
  addVariant(variant: CapVariantInsert): Promise<CapVariant>
}
