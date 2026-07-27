import type { TshirtsRepository } from '@/lib/domain/repositories/tshirts_repository'
import type { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from '@/types/database'
import type { TshirtsDatasource, TshirtsPageFilters, TshirtsPageParams, TshirtsPageResult } from '../datasources/tshirts_datasource'

// tshirt_variants tiene una fila por combinación color+talla; la card solo
// necesita una fila por talla, disponible si algún color de esa talla lo está.
function dedupeVariantsBySize(variants: TshirtVariant[]): TshirtVariant[] {
  const bySize = new Map<string, TshirtVariant>()

  for (const variant of variants) {
    const existing = bySize.get(variant.size)
    if (!existing || (variant.available && !existing.available)) {
      bySize.set(variant.size, variant)
    }
  }

  return Array.from(bySize.values())
}

export class TshirtsRepositoryImpl implements TshirtsRepository {

  constructor(private datasource: TshirtsDatasource) {}
  async getTshirts(): Promise<Tshirt[]> {
    const tshirts = await this.datasource.getAllTshirts()
    return tshirts.map((tshirt) => ({
      ...tshirt,
      tshirt_variants: dedupeVariantsBySize(tshirt.tshirt_variants ?? []),
    }))
  }
  async getTshirtsPage(filters: TshirtsPageFilters, params: TshirtsPageParams): Promise<TshirtsPageResult> {
    const result = await this.datasource.getTshirtsPage(filters, params)
    return {
      ...result,
      items: result.items.map((tshirt) => ({
        ...tshirt,
        tshirt_variants: dedupeVariantsBySize(tshirt.tshirt_variants ?? []),
      })),
    }
  }
  getTshirt(id: string): Promise<Tshirt | null> {
    return this.datasource.getTshirtById(id)
  }
  // Sin dedupeVariantsBySize a propósito: la ficha de producto
  // (ProductPurchasePanel) necesita la matriz completa color×talla para
  // poder ofrecer selector de color, a diferencia de ProductCard en los
  // listados (getTshirts/getTshirtsPage), que solo necesita disponibilidad
  // por talla.
  getTshirtBySlug(slug: string, onlyPublic: boolean): Promise<Tshirt | null> {
    return this.datasource.getTshirtBySlug(slug, onlyPublic)
  }
  slugExists(slug: string, excludeId?: string): Promise<boolean> {
    return this.datasource.slugExists(slug, excludeId)
  }
  createTshirt(tshirt: TshirtInsert): Promise<Tshirt> {
    return this.datasource.createTshirt(tshirt)
  }
  updateTshirt(id: string, updates: TshirtUpdate): Promise<Tshirt> {
    return this.datasource.updateTshirt(id, updates)
  }
  deleteTshirt(id: string): Promise<void> {
    return this.datasource.deleteTshirt(id)
  }

  addImage(tshirtId: string, url: string, sequence: number): Promise<TshirtImage> {
    return this.datasource.addImage(tshirtId, url, sequence)
  }
  deleteImage(imageId: string): Promise<void> {
    return this.datasource.deleteImage(imageId)
  }
  async setMainImage(tshirtId: string, imageId: string): Promise<void> {
    const images = await this.datasource.getImagesByTshirtId(tshirtId)
    const rest = images.filter((image) => image.id !== imageId)

    await Promise.all([
      this.datasource.updateImageSequence(imageId, 0),
      ...rest.map((image, index) => this.datasource.updateImageSequence(image.id, index + 1)),
    ])
  }

  addVariant(variant: TshirtVariantInsert): Promise<TshirtVariant> {
    return this.datasource.addVariant(variant)
  }
  addVariants(variants: TshirtVariantInsert[]): Promise<TshirtVariant[]> {
    return this.datasource.addVariants(variants)
  }
  updateVariant(id: string, updates: Partial<Pick<TshirtVariant, 'available'>>): Promise<TshirtVariant> {
    return this.datasource.updateVariant(id, updates)
  }
  deleteVariant(id: string): Promise<void> {
    return this.datasource.deleteVariant(id)
  }
}
