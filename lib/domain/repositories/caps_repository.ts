import type { Cap, CapImage, CapInsert, CapUpdate, CapVariant, CapVariantInsert } from '@/types/database'
import type { CapsPageFilters, CapsPageParams, CapsPageResult } from '@/lib/infrastructure/datasources/caps_datasource'

export interface CapsRepository {
  getCaps(): Promise<Cap[]>
  getCapsPage(filters: CapsPageFilters, params: CapsPageParams): Promise<CapsPageResult>
  getCap(id: string): Promise<Cap | null>
  getCapBySlug(slug: string, onlyPublic: boolean): Promise<Cap | null>
  slugExists(slug: string, excludeId?: string): Promise<boolean>
  createCap(cap: CapInsert): Promise<Cap>
  updateCap(id: string, updates: CapUpdate): Promise<Cap>
  deleteCap(id: string): Promise<void>

  addImage(capId: string, url: string, sequence: number): Promise<CapImage>
  deleteImage(imageId: string): Promise<void>
  setMainImage(capId: string, imageId: string): Promise<void>

  addVariant(variant: CapVariantInsert): Promise<CapVariant>
}
