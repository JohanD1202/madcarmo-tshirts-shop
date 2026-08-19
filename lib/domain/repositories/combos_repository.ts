import type { Combo, ComboImage, ComboInsert, ComboUpdate } from '@/types/database'
import type { CombosPageFilters, CombosPageParams, CombosPageResult } from '@/lib/infrastructure/datasources/combos_datasource'

// Mismo rol que CapsRepository/TshirtsRepository: capa de dominio entre el
// servicio y el datasource.
export interface CombosRepository {
  getCombosPage(filters: CombosPageFilters, params: CombosPageParams): Promise<CombosPageResult>
  getCombo(id: string): Promise<Combo | null>
  getComboBySlug(slug: string, onlyPublic: boolean): Promise<Combo | null>
  slugExists(slug: string, excludeId?: string): Promise<boolean>
  createCombo(combo: ComboInsert): Promise<Combo>
  updateCombo(id: string, updates: ComboUpdate): Promise<Combo>
  deleteCombo(id: string): Promise<void>

  addImage(comboId: string, url: string, sequence: number): Promise<ComboImage>
  deleteImage(imageId: string): Promise<void>
  setMainImage(comboId: string, imageId: string): Promise<void>
}
