import { Combo, ComboImage, ComboInsert, ComboUpdate } from '@/types/database'

export type ComboVisibilityFilter = 'all' | 'visible' | 'hidden'

// Mismo contrato que CapsPageFilters (ver caps_datasource.ts). categoryIds/
// tagIds filtran vía combo_categories/combo_tags. `genderIds` es un array
// (OR entre varios géneros a la vez en el filtro admin) aunque
// combo.gender_id sea una FK de uno-a-uno, mismo criterio que
// CapsPageFilters.genderIds.
export type CombosPageFilters = {
  search?: string
  genderIds?: string[]
  categoryIds?: string[]
  tagIds?: string[]
  visibility?: ComboVisibilityFilter
  onlyPublic?: boolean
  ids?: string[]
  orderBy?: 'created_at' | 'display_order'
}

export type CombosPageParams = {
  page: number
  pageSize: number
}

export type CombosPageResult = {
  items: Combo[]
  total: number
}

export interface CombosDatasource {
  getCombosPage(filters: CombosPageFilters, params: CombosPageParams): Promise<CombosPageResult>
  getComboById(id: string): Promise<Combo | null>
  getComboBySlug(slug: string, onlyPublic: boolean): Promise<Combo | null>
  slugExists(slug: string, excludeId?: string): Promise<boolean>
  createCombo(combo: ComboInsert): Promise<Combo>
  updateCombo(id: string, updates: ComboUpdate): Promise<Combo>
  deleteCombo(id: string): Promise<void>

  addImage(comboId: string, url: string, sequence: number): Promise<ComboImage>
  deleteImage(imageId: string): Promise<void>
  getImagesByComboId(comboId: string): Promise<ComboImage[]>
  updateImageSequence(imageId: string, sequence: number): Promise<void>
}
