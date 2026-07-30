'use client'

import { useState } from 'react'
import { Trash2 } from 'lucide-react'
import type { Category, Gender, Promotion, Tag } from '@/types/database'
import BulkTshirtImagesManager, { type DraftImage } from './BulkTshirtImagesManager'
import BulkTshirtPriceModal from './BulkTshirtPriceModal'
import BulkTshirtVariantsModal from './BulkTshirtVariantsModal'
import BulkTshirtPromotionModal from './BulkTshirtPromotionModal'
import BulkTshirtCategoryModal, { type CategoryOverrideValue } from './BulkTshirtCategoryModal'
import type { DraftVariant } from './BulkVariantsPicker'
import type { BulkGlobalConfig } from './BulkGlobalConfigForm'

// Overrides individuales de una tarjeta: una clave AUSENTE (undefined)
// significa "usar el valor de Configuración para todas las camisetas"; una
// clave PRESENTE (incluso con un valor "vacío" válido, como promotionId:
// null para "sin promoción") significa que esta camiseta lo sobrescribe.
// categoryIds/genderIds/tagIds se fijan siempre juntos (ver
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

export type DraftTshirtCard = {
  tshirtId: string
  images: DraftImage[]
  name: string
  description: string
  overrides: DraftTshirtOverrides
}

type BulkTshirtCardProps = {
  index: number
  card: DraftTshirtCard
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  globalConfig: BulkGlobalConfig
  onChange: (next: DraftTshirtCard) => void
  onRemove: () => void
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

// Tarjeta de una camiseta dentro del lote de Carga Masiva. Nombre,
// descripción e imágenes se editan directamente acá; precio, variantes,
// promoción, categoría, género y etiquetas viven por defecto en
// "Configuración para todas las camisetas" (BulkGlobalConfigForm, sin
// cambios) pero cada uno puede sobrescribirse solo para ESTA camiseta desde
// su propio modal (ver DraftTshirtOverrides) — cada botón abre un modal
// específico para ese campo únicamente, reutilizando exactamente los mismos
// componentes que ya usa el resto de Carga Masiva/CRUD individual
// (BulkVariantsPicker, BulkPromotionsPicker, ChipMultiSelect).
export default function BulkTshirtCard({
  index,
  card,
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  globalConfig,
  onChange,
  onRemove,
}: BulkTshirtCardProps) {
  const [openModal, setOpenModal] = useState<OverrideModal>(null)

  const { overrides } = card
  const hasPriceOverride = overrides.price !== undefined
  const hasVariantsOverride = overrides.variants !== undefined
  const hasPromotionOverride = overrides.promotionId !== undefined
  const hasCategoryOverride = overrides.categoryIds !== undefined

  function setOverrides(next: DraftTshirtOverrides) {
    onChange({ ...card, overrides: next })
  }

  function handleSavePrice(price: string) {
    setOverrides({ ...overrides, price })
    setOpenModal(null)
  }
  function handleClearPrice() {
    setOverrides(omit(overrides, ['price']))
    setOpenModal(null)
  }

  function handleSaveVariants(variants: DraftVariant[]) {
    setOverrides({ ...overrides, variants })
    setOpenModal(null)
  }
  function handleClearVariants() {
    setOverrides(omit(overrides, ['variants']))
    setOpenModal(null)
  }

  function handleSavePromotion(promotionId: string | null) {
    setOverrides({ ...overrides, promotionId })
    setOpenModal(null)
  }
  function handleClearPromotion() {
    setOverrides(omit(overrides, ['promotionId']))
    setOpenModal(null)
  }

  function handleSaveCategory(value: CategoryOverrideValue) {
    setOverrides({ ...overrides, ...value })
    setOpenModal(null)
  }
  function handleClearCategory() {
    setOverrides(omit(overrides, ['categoryIds', 'genderIds', 'tagIds']))
    setOpenModal(null)
  }

  return (
    <div className="bg-white rounded-2xl border p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-400">Camiseta {index + 1}</span>
        <button
          type="button"
          onClick={onRemove}
          className="text-gray-400 hover:text-red-600 transition"
          title="Quitar del lote"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <BulkTshirtImagesManager
        tshirtId={card.tshirtId}
        images={card.images}
        onChange={(images) => onChange({ ...card, images })}
      />

      <div>
        <label className="block text-xs font-medium mb-1">
          Nombre <span className="text-red-600">*</span>
        </label>
        <input
          type="text"
          value={card.name}
          onChange={(e) => onChange({ ...card, name: e.target.value })}
          placeholder="Ej: Camiseta Bad Bunny - Un verano sin ti"
          className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Descripción</label>
        <textarea
          value={card.description}
          onChange={(e) => onChange({ ...card, description: e.target.value })}
          placeholder="Descripción de la camiseta..."
          rows={2}
          className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
        />
      </div>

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
          initialValue={overrides.price ?? globalConfig.price}
          hasOverride={hasPriceOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSavePrice}
          onClear={handleClearPrice}
        />
      )}

      {openModal === 'variants' && (
        <BulkTshirtVariantsModal
          initialVariants={overrides.variants ?? globalConfig.variants}
          hasOverride={hasVariantsOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSaveVariants}
          onClear={handleClearVariants}
        />
      )}

      {openModal === 'promotion' && (
        <BulkTshirtPromotionModal
          availablePromotions={availablePromotions}
          initialPromotionId={overrides.promotionId !== undefined ? overrides.promotionId : globalConfig.promotionId}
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
            categoryIds: overrides.categoryIds ?? globalConfig.categoryIds,
            genderIds: overrides.genderIds ?? globalConfig.genderIds,
            tagIds: overrides.tagIds ?? globalConfig.tagIds,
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
