import type { CombosRepository } from '@/lib/domain/repositories/combos_repository'
import type { Combo, ComboImage, ComboInsert, ComboUpdate } from '@/types/database'
import type { CombosDatasource, CombosPageFilters, CombosPageParams, CombosPageResult } from '../datasources/combos_datasource'

// Mismo rol que CapsRepositoryImpl: capa de dominio entre el servicio y el
// datasource.
export class CombosRepositoryImpl implements CombosRepository {

  constructor(private datasource: CombosDatasource) {}

  getCombosPage(filters: CombosPageFilters, params: CombosPageParams): Promise<CombosPageResult> {
    return this.datasource.getCombosPage(filters, params)
  }
  getCombo(id: string): Promise<Combo | null> {
    return this.datasource.getComboById(id)
  }
  getComboBySlug(slug: string, onlyPublic: boolean): Promise<Combo | null> {
    return this.datasource.getComboBySlug(slug, onlyPublic)
  }
  slugExists(slug: string, excludeId?: string): Promise<boolean> {
    return this.datasource.slugExists(slug, excludeId)
  }
  createCombo(combo: ComboInsert): Promise<Combo> {
    return this.datasource.createCombo(combo)
  }
  updateCombo(id: string, updates: ComboUpdate): Promise<Combo> {
    return this.datasource.updateCombo(id, updates)
  }
  deleteCombo(id: string): Promise<void> {
    return this.datasource.deleteCombo(id)
  }

  addImage(comboId: string, url: string, sequence: number): Promise<ComboImage> {
    return this.datasource.addImage(comboId, url, sequence)
  }
  deleteImage(imageId: string): Promise<void> {
    return this.datasource.deleteImage(imageId)
  }
  async setMainImage(comboId: string, imageId: string): Promise<void> {
    const images = await this.datasource.getImagesByComboId(comboId)
    const rest = images.filter((image) => image.id !== imageId)

    await Promise.all([
      this.datasource.updateImageSequence(imageId, 0),
      ...rest.map((image, index) => this.datasource.updateImageSequence(image.id, index + 1)),
    ])
  }
}
