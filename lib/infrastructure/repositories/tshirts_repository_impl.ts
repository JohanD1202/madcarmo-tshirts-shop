import type { TshirtsRepository } from '@/lib/domain/repositories/tshirts_repository'
import type { Tshirt, TshirtInsert, TshirtVariant } from '@/types/database'
import type { TshirtsDatasource } from '../datasources/tshirts_datasource'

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
  getTshirt(id: string): Promise<Tshirt | null> {
    return this.datasource.getTshirtById(id)
  }
  createTshirt(tshirt: TshirtInsert): Promise<Tshirt> {
    return this.datasource.createTshirt(tshirt)
  }
  updateTshirt(id: string, updates: Partial<Tshirt>): Promise<Tshirt> {
    return this.datasource.updateTshirt(id, updates)
  }
  deleteTshirt(id: string): Promise<void> {
    return this.datasource.deleteTshirt(id)
  }
}