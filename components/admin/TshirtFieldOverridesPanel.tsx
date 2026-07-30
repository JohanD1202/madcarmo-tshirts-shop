'use client'

import { useState } from 'react'
import type { Category, Gender, Promotion, Tag } from '@/types/database'
import BulkTshirtPriceModal from './BulkTshirtPriceModal'
import BulkTshirtVariantsModal from './BulkTshirtVariantsModal'
import BulkTshirtPromotionModal from './BulkTshirtPromotionModal'
import BulkTshirtCategoryModal, { type CategoryOverrideValue } from './BulkTshirtCategoryModal'
import type { DraftVariant } from './BulkVariantsPicker'

// Overrides individuales de una camiseta dentro de un lote (Carga Masiva o
// Edición Masiva): una clave AUSENTE (undefined) significa "usar el valor
// de referencia de esa pantalla" (la Configuración global en Carga Masiva,
// o el valor ACTUALMENTE guardado en Edición Masiva — ver los `fallback*`
// más abajo); una clave PRESENTE (incluso con un valor "vacío" válido, como
// promotionId: null para "sin promoción") significa que esta camiseta lo
// sobrescribe. categoryIds/genderIds/tagIds se fijan siempre juntos (ver
// BulkTshirtCategoryModal) porque dependen entre sí, igual que en el CRUD
// individual.
export type DraftTshirtOverrides = {
  price?: string
  categoryIds?: string[]
  genderIds?: string[]
  tagIds?: string[]
  variants?: DraftVariant[]
  promotionId?: string | null
}

type OverrideModal = 'price' | 'variants' | 'promotion' | 'category' | null

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="text-[10px] bg-black text-white px-2 py-1 rounded-full">{children}</span>
}

function omit<T extends object, K extends keyof T>(obj: T, keys: K[]): Omit<T, K> {
  const copy = { ...obj }
  for (const key of keys) delete copy[key]
  return copy
}

type TshirtFieldOverridesPanelProps = {
  overrides: DraftTshirtOverrides
  onOverridesChange: (next: DraftTshirtOverrides) => void
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  // Valor a mostrar en cada modal cuando la camiseta TODAVÍA no tiene
  // override propio. En Carga Masiva (BulkTshirtCard) es "Configuración
  // para todas las camisetas"; en Edición Masiva (BulkEditCard) es el valor
  // ACTUALMENTE guardado para esa camiseta — cada pantalla decide qué pasar
  // acá, este componente no lo asume.
  fallbackPrice: string
  fallbackVariants: DraftVariant[]
  fallbackPromotionId: string | null
  fallbackCategoryIds: string[]
  fallbackGenderIds: string[]
  fallbackTagIds: string[]
}

// Botones "Asignar ... individual" + sus 4 modales — pieza compartida entre
// BulkTshirtCard (Carga Masiva) y BulkEditCard (Edición Masiva) para no
// duplicar esta lógica en dos archivos: mismos componentes/modales en
// ambas pantallas (BulkTshirtPriceModal/BulkTshirtVariantsModal/
// BulkTshirtPromotionModal/BulkTshirtCategoryModal, ninguno modificado),
// mismo criterio de "override presente vs. ausente", mismas badges. Quién
// usa este panel decide únicamente el valor de referencia que ve cada
// modal cuando la camiseta no tiene override todavía (los `fallback*`).
export default function TshirtFieldOverridesPanel({
  overrides,
  onOverridesChange,
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  fallbackPrice,
  fallbackVariants,
  fallbackPromotionId,
  fallbackCategoryIds,
  fallbackGenderIds,
  fallbackTagIds,
}: TshirtFieldOverridesPanelProps) {
  const [openModal, setOpenModal] = useState<OverrideModal>(null)

  const hasPriceOverride = overrides.price !== undefined
  const hasVariantsOverride = overrides.variants !== undefined
  const hasPromotionOverride = overrides.promotionId !== undefined
  const hasCategoryOverride = overrides.categoryIds !== undefined

  function handleSavePrice(price: string) {
    onOverridesChange({ ...overrides, price })
    setOpenModal(null)
  }
  function handleClearPrice() {
    onOverridesChange(omit(overrides, ['price']))
    setOpenModal(null)
  }

  function handleSaveVariants(variants: DraftVariant[]) {
    onOverridesChange({ ...overrides, variants })
    setOpenModal(null)
  }
  function handleClearVariants() {
    onOverridesChange(omit(overrides, ['variants']))
    setOpenModal(null)
  }

  function handleSavePromotion(promotionId: string | null) {
    onOverridesChange({ ...overrides, promotionId })
    setOpenModal(null)
  }
  function handleClearPromotion() {
    onOverridesChange(omit(overrides, ['promotionId']))
    setOpenModal(null)
  }

  function handleSaveCategory(value: CategoryOverrideValue) {
    onOverridesChange({ ...overrides, ...value })
    setOpenModal(null)
  }
  function handleClearCategory() {
    onOverridesChange(omit(overrides, ['categoryIds', 'genderIds', 'tagIds']))
    setOpenModal(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setOpenModal('price')}
          className="text-xs border rounded-lg px-2 py-1.5 hover:border-black transition"
        >
          Asignar precio individual
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('variants')}
          className="text-xs border rounded-lg px-2 py-1.5 hover:border-black transition"
        >
          Asignar variantes individuales
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('promotion')}
          className="text-xs border rounded-lg px-2 py-1.5 hover:border-black transition"
        >
          Asignar promoción individual
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('category')}
          className="text-xs border rounded-lg px-2 py-1.5 hover:border-black transition"
        >
          Asignar categoría individual
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('category')}
          className="text-xs border rounded-lg px-2 py-1.5 hover:border-black transition"
        >
          Asignar género individual
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('category')}
          className="text-xs border rounded-lg px-2 py-1.5 hover:border-black transition"
        >
          Asignar etiquetas individuales
        </button>
      </div>

      {(hasPriceOverride || hasVariantsOverride || hasPromotionOverride || hasCategoryOverride) && (
        <div className="flex flex-wrap gap-1">
          {hasPriceOverride && <Badge>Precio individual asignado</Badge>}
          {hasVariantsOverride && <Badge>Variantes individuales asignadas</Badge>}
          {hasPromotionOverride && <Badge>Promoción individual asignada</Badge>}
          {hasCategoryOverride && <Badge>Categoría/género/etiquetas individuales</Badge>}
        </div>
      )}

      {openModal === 'price' && (
        <BulkTshirtPriceModal
          initialValue={overrides.price ?? fallbackPrice}
          hasOverride={hasPriceOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSavePrice}
          onClear={handleClearPrice}
        />
      )}

      {openModal === 'variants' && (
        <BulkTshirtVariantsModal
          initialVariants={overrides.variants ?? fallbackVariants}
          hasOverride={hasVariantsOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSaveVariants}
          onClear={handleClearVariants}
        />
      )}

      {openModal === 'promotion' && (
        <BulkTshirtPromotionModal
          availablePromotions={availablePromotions}
          initialPromotionId={overrides.promotionId !== undefined ? overrides.promotionId : fallbackPromotionId}
          hasOverride={hasPromotionOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSavePromotion}
          onClear={handleClearPromotion}
        />
      )}

      {openModal === 'category' && (
        <BulkTshirtCategoryModal
          categories={categories}
          genders={genders}
          tags={tags}
          tagCategoryIds={tagCategoryIds}
          initialValue={{
            categoryIds: overrides.categoryIds ?? fallbackCategoryIds,
            genderIds: overrides.genderIds ?? fallbackGenderIds,
            tagIds: overrides.tagIds ?? fallbackTagIds,
          }}
          hasOverride={hasCategoryOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSaveCategory}
          onClear={handleClearCategory}
        />
      )}
    </div>
  )
}
