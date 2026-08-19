import type { CapsRepository } from '@/lib/domain/repositories/caps_repository'
import type { Cap, CapImage, CapInsert, CapUpdate, CapVariant, CapVariantInsert } from '@/types/database'
import type { CapsDatasource, CapsPageFilters, CapsPageParams, CapsPageResult } from '../datasources/caps_datasource'

// Mismo rol que TshirtsRepositoryImpl (ver tshirts_repository_impl.ts): capa
// de dominio entre el servicio y el datasource. Sin ningún equivalente a
// selectCardVariants (Gorras no tiene color, así que no hay nada que filtrar
// por "color por defecto de la tarjeta") — por ahora es un passthrough,
// listo para absorber reglas de negocio propias de Gorras más adelante.
export class CapsRepositoryImpl implements CapsRepository {

  constructor(private datasource: CapsDatasource) {}

  getCaps(): Promise<Cap[]> {
    return this.datasource.getAllCaps()
  }
  getCapsPage(filters: CapsPageFilters, params: CapsPageParams): Promise<CapsPageResult> {
    return this.datasource.getCapsPage(filters, params)
  }
  getCap(id: string): Promise<Cap | null> {
    return this.datasource.getCapById(id)
  }
  getCapBySlug(slug: string, onlyPublic: boolean): Promise<Cap | null> {
    return this.datasource.getCapBySlug(slug, onlyPublic)
  }
  slugExists(slug: string, excludeId?: string): Promise<boolean> {
    return this.datasource.slugExists(slug, excludeId)
  }
  createCap(cap: CapInsert): Promise<Cap> {
    return this.datasource.createCap(cap)
  }
  updateCap(id: string, updates: CapUpdate): Promise<Cap> {
    return this.datasource.updateCap(id, updates)
  }
  deleteCap(id: string): Promise<void> {
    return this.datasource.deleteCap(id)
  }

  addImage(capId: string, url: string, sequence: number): Promise<CapImage> {
    return this.datasource.addImage(capId, url, sequence)
  }
  deleteImage(imageId: string): Promise<void> {
    return this.datasource.deleteImage(imageId)
  }
  async setMainImage(capId: string, imageId: string): Promise<void> {
    const images = await this.datasource.getImagesByCapId(capId)
    const rest = images.filter((image) => image.id !== imageId)

    await Promise.all([
      this.datasource.updateImageSequence(imageId, 0),
      ...rest.map((image, index) => this.datasource.updateImageSequence(image.id, index + 1)),
    ])
  }

  addVariant(variant: CapVariantInsert): Promise<CapVariant> {
    return this.datasource.addVariant(variant)
  }
}
