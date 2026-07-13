import { TshirtsRepositoryImpl } from '@/lib/infrastructure/repositories/tshirts_repository_impl'
import { TshirtsDatasourceImpl } from '../infrastructure/datasources/tshirts_datasource_impl'
import type { TshirtInsert, TshirtUpdate, TshirtVariantInsert } from '@/types/database'

const repo = new TshirtsRepositoryImpl(new TshirtsDatasourceImpl())

export async function getTshirts() {
  return repo.getTshirts()
}

export async function getTshirt(id: string) {
  return repo.getTshirt(id)
}

export async function createTshirt(tshirt: TshirtInsert) {
  return repo.createTshirt(tshirt)
}

export async function updateTshirt(id: string, updates: TshirtUpdate) {
  return repo.updateTshirt(id, updates)
}

export async function deleteTshirt(id: string) {
  return repo.deleteTshirt(id)
}

export async function addTshirtImage(tshirtId: string, url: string, sequence: number) {
  return repo.addImage(tshirtId, url, sequence)
}

export async function deleteTshirtImage(imageId: string) {
  return repo.deleteImage(imageId)
}

export async function setMainTshirtImage(tshirtId: string, imageId: string) {
  return repo.setMainImage(tshirtId, imageId)
}

export async function addTshirtVariant(variant: TshirtVariantInsert) {
  return repo.addVariant(variant)
}

export async function addTshirtVariants(variants: TshirtVariantInsert[]) {
  return repo.addVariants(variants)
}

export async function updateTshirtVariant(id: string, available: boolean) {
  return repo.updateVariant(id, { available })
}

export async function deleteTshirtVariant(id: string) {
  return repo.deleteVariant(id)
}
