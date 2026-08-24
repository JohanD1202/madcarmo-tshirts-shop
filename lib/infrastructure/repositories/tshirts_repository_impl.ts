import type { TshirtsRepository } from '@/lib/domain/repositories/tshirts_repository'
import type { Tshirt, TshirtInsert, TshirtUpdate, TshirtImage, TshirtVariant, TshirtVariantInsert } from '@/types/database'
import type { TshirtsDatasource, TshirtsPageFilters, TshirtsPageParams, TshirtsPageResult, TshirtRankingRow } from '../datasources/tshirts_datasource'
import { pickCardDefaultColor } from '@/lib/tshirts/card_default_color'

// tshirt_variants tiene una fila por combinación color+talla; la card de
// listado no ofrece selector de color, así que el flujo de "agregar al
// carrito" desde el hover necesita un único color elegido de antemano (no
// una variante por talla del mejor color disponible, que podía no
// coincidir con el color que realmente se agrega). Antes era siempre un
// color fijo ('negro'); ahora se resuelve por producto según prioridad
// (Negro > único color > Blanco > Crema > cualquiera al azar — ver
// pickCardDefaultColor). Sin colores, `chosen` es null y se devuelve un
// arreglo vacío — mismo comportamiento seguro que ya tenía esta función
// para un producto sin ninguna variante del color fijo anterior.
function selectCardVariants(variants: TshirtVariant[]): TshirtVariant[] {
  const chosen = pickCardDefaultColor(variants.map((v) => v.color))
  if (chosen === null) return []
  return variants.filter((variant) => variant.color.trim().toLowerCase() === chosen)
}

export class TshirtsRepositoryImpl implements TshirtsRepository {

  constructor(private datasource: TshirtsDatasource) {}
  async getTshirts(): Promise<Tshirt[]> {
    const tshirts = await this.datasource.getAllTshirts()
    return tshirts.map((tshirt) => ({
      ...tshirt,
      tshirt_variants: selectCardVariants(tshirt.tshirt_variants ?? []),
    }))
  }
  async getTshirtsPage(filters: TshirtsPageFilters, params: TshirtsPageParams): Promise<TshirtsPageResult> {
    const result = await this.datasource.getTshirtsPage(filters, params)
    return {
      ...result,
      items: result.items.map((tshirt) => ({
        ...tshirt,
        tshirt_variants: selectCardVariants(tshirt.tshirt_variants ?? []),
      })),
    }
  }
  getTshirtRankingRows(filters: TshirtsPageFilters): Promise<TshirtRankingRow[]> {
    return this.datasource.getTshirtRankingRows(filters)
  }
  async getTshirtsByIds(ids: string[]): Promise<Tshirt[]> {
    const items = await this.datasource.getTshirtsByIds(ids)
    return items.map((tshirt) => ({
      ...tshirt,
      tshirt_variants: selectCardVariants(tshirt.tshirt_variants ?? []),
    }))
  }
  getTshirt(id: string): Promise<Tshirt | null> {
    return this.datasource.getTshirtById(id)
  }
  searchTitleSuggestions(query: string, limit: number): Promise<string[]> {
    return this.datasource.searchTitleSuggestions(query, limit)
  }
  // Sin selectCardVariants a propósito: la ficha de producto
  // (ProductPurchasePanel) necesita la matriz completa color×talla para
  // poder ofrecer selector de color, a diferencia de ProductCard en los
  // listados (getTshirts/getTshirtsPage/getTshirtsByIds), que solo agrega en
  // CARD_DEFAULT_COLOR.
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
  deleteImages(imageIds: string[]): Promise<void> {
    return this.datasource.deleteImages(imageIds)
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
  deleteVariants(ids: string[]): Promise<void> {
    return this.datasource.deleteVariants(ids)
  }
}
