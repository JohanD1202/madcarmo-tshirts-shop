import { cache } from 'react'
import { createClient } from '@/lib/supabase/server'
import { handleError } from '@/lib/errors/app_error'
import {
  getPromotions,
  isPromotionInEffect,
  getTshirtIdsOnSale,
  getCapIdsOnSale,
  getComboIdsOnSale,
  getActivePromotionsForProducts,
  getActivePromotionsForCaps,
  getActivePromotionsForCombos,
} from '@/lib/services/promotions_service'
import type { Promotion } from '@/types/database'

export type SaleMenuTipo = 'camisetas' | 'gorras' | 'combos'

export type SaleMenuSection = {
  tipo: SaleMenuTipo
  label: string
  // Porcentajes de descuento distintos, vigentes y aplicables a >= 1 producto
  // de este tipo, ordenados ascendente. Puede venir vacío si el tipo solo
  // está en Sale por promociones de monto fijo / envío gratis — el tipo sigue
  // apareciendo (su link a /sale?tipo= funciona), solo sin submenú de %.
  discounts: number[]
}

const LABEL: Record<SaleMenuTipo, string> = {
  camisetas: 'Camisetas',
  gorras: 'Gorras',
  combos: 'Combos',
}

// Solo cuenta un porcentaje si viene de una promoción de tipo 'percentage'
// con valor > 0. free_shipping / fixed_amount nunca aportan un "% OFF".
function percentages(promos: Promotion[]): number[] {
  return promos
    .filter((p) => p.discount_type === 'percentage' && Number(p.discount_value) > 0)
    .map((p) => Math.round(Number(p.discount_value)))
}

function dedupeSorted(values: number[]): number[] {
  return Array.from(new Set(values)).sort((a, b) => a - b)
}

// Datos del mega-menú "Sale" del header (tipo -> lista de % OFF vigentes),
// llamado desde app/layout.tsx en cada request (mismo criterio de no-caché que
// getHeaderNavData, ver ese archivo). Cacheado por request con cache().
//
// Fuente de verdad ÚNICA y compartida con /sale y el checkout:
//   * qué tipos están en Sale  -> getTshirtIdsOnSale / getCapIdsOnSale /
//     getComboIdsOnSale (targets vigentes; camisetas con herencia por
//     colección/etiqueta/género + "aplicar a todas"; combos solo directo).
//   * qué % aplican a cada tipo -> getActivePromotionsFor{Products,Caps,Combos}
//     sobre esos mismos ids (nunca una consulta por producto).
// Un tipo aparece solo si tiene >= 1 producto en Sale; un % aparece solo si
// >= 1 promoción vigente de ese % cubre >= 1 producto elegible de ese tipo.
export const getSaleMenu = cache(async (): Promise<SaleMenuSection[]> => {
  const promotions = await getPromotions()
  const inEffect = promotions.filter((p) => isPromotionInEffect(p))
  if (inEffect.length === 0) return []

  const [tshirtIds, capIds, comboIds] = await Promise.all([
    getTshirtIdsOnSale(),
    getCapIdsOnSale(),
    getComboIdsOnSale(),
  ])

  // --- Camisetas: para reutilizar getActivePromotionsForProducts (que resuelve
  // directo + herencia + "aplicar a todas") hay que aportar las
  // colecciones/etiquetas/géneros reales de cada camiseta en Sale — las mismas
  // 3 tablas puente que ya usa getTshirtIdsOnSale para la herencia, en 3
  // queries en lote (no una por camiseta). ---
  let tshirtDiscounts: number[] = []
  if (tshirtIds.size > 0) {
    const ids = Array.from(tshirtIds)
    const supabase = await createClient()
    const [cats, tags, genders] = await Promise.all([
      supabase.from('tshirt_categories').select('tshirt_id, category_id').in('tshirt_id', ids),
      supabase.from('tshirt_tags').select('tshirt_id, tag_id').in('tshirt_id', ids),
      supabase.from('tshirt_genders').select('tshirt_id, gender_id').in('tshirt_id', ids),
    ])
    handleError(cats.error)
    handleError(tags.error)
    handleError(genders.error)

    const group = (rows: { tshirt_id: string }[] | null, key: 'category_id' | 'tag_id' | 'gender_id') => {
      const map = new Map<string, string[]>()
      for (const row of rows ?? []) {
        const value = (row as Record<string, string>)[key]
        const list = map.get(row.tshirt_id) ?? []
        list.push(value)
        map.set(row.tshirt_id, list)
      }
      return map
    }
    const catBy = group(cats.data, 'category_id')
    const tagBy = group(tags.data, 'tag_id')
    const genBy = group(genders.data, 'gender_id')

    const promosByTshirt = await getActivePromotionsForProducts(
      ids.map((id) => ({
        id,
        categoryIds: catBy.get(id) ?? [],
        tagIds: tagBy.get(id) ?? [],
        genderIds: genBy.get(id) ?? [],
      }))
    )
    tshirtDiscounts = Array.from(promosByTshirt.values()).flatMap(percentages)
  }

  const [promosByCap, promosByCombo] = await Promise.all([
    getActivePromotionsForCaps(Array.from(capIds)),
    getActivePromotionsForCombos(Array.from(comboIds)),
  ])
  const capDiscounts = Array.from(promosByCap.values()).flatMap(percentages)
  const comboDiscounts = Array.from(promosByCombo.values()).flatMap(percentages)

  const sections: SaleMenuSection[] = []
  if (tshirtIds.size > 0) sections.push({ tipo: 'camisetas', label: LABEL.camisetas, discounts: dedupeSorted(tshirtDiscounts) })
  if (capIds.size > 0) sections.push({ tipo: 'gorras', label: LABEL.gorras, discounts: dedupeSorted(capDiscounts) })
  if (comboIds.size > 0) sections.push({ tipo: 'combos', label: LABEL.combos, discounts: dedupeSorted(comboDiscounts) })
  return sections
})
