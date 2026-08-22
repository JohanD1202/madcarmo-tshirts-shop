'use client'

import { useState } from 'react'
import type { Category, Gender, Tag } from '@/types/database'
import BulkTshirtPriceModal from './BulkTshirtPriceModal'
import BulkCapStockModal from './BulkCapStockModal'
import BulkCapCategoryModal, { type CapDetailsOverrideValue } from './BulkCapCategoryModal'

// Overrides individuales de una gorra dentro de un lote (Carga Masiva o
// Edición Masiva) — equivalente reducido de DraftTshirtOverrides
// (TshirtFieldOverridesPanel.tsx): Gorras no tiene variantes ni promoción,
// así que solo hay 2 grupos de campos. Una clave AUSENTE (undefined)
// significa "usar el valor de referencia de esa pantalla" (la Configuración
// global en Carga Masiva, o el valor ACTUALMENTE guardado en Edición Masiva
// — ver los `fallback*` más abajo); una clave PRESENTE significa que esta
// gorra lo sobrescribe. genderIds/color/colorHex/categoryIds/tagIds se fijan
// siempre juntos (ver BulkCapCategoryModal) porque dependen entre sí, igual
// que en el CRUD individual (CapForm).
export type DraftCapOverrides = {
  price?: string
  stock?: string
  genderIds?: string[]
  color?: string
  colorHex?: string
  categoryIds?: string[]
  tagIds?: string[]
}

type OverrideModal = 'price' | 'stock' | 'details' | null

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="text-[10px] bg-black text-white px-2 py-1 rounded-full">{children}</span>
}

function omit<T extends object, K extends keyof T>(obj: T, keys: K[]): Omit<T, K> {
  const copy = { ...obj }
  for (const key of keys) delete copy[key]
  return copy
}

type CapFieldOverridesPanelProps = {
  overrides: DraftCapOverrides
  onOverridesChange: (next: DraftCapOverrides) => void
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  // Valor a mostrar en cada modal cuando la gorra TODAVÍA no tiene override
  // propio. En Carga Masiva (BulkCapCard) es "Configuración para todas las
  // gorras"; en Edición Masiva (BulkEditCapCard) es el valor ACTUALMENTE
  // guardado para esa gorra — cada pantalla decide qué pasar acá, este
  // componente no lo asume.
  fallbackPrice: string
  fallbackStock: string
  fallbackGenderIds: string[]
  fallbackColor: string
  fallbackColorHex: string
  fallbackCategoryIds: string[]
  fallbackTagIds: string[]
}

// Botones "Asignar ... individual" + sus 2 modales — pieza compartida entre
// BulkCapCard (Carga Masiva) y BulkEditCapCard (Edición Masiva) para no
// duplicar esta lógica en dos archivos, mismo rol que
// TshirtFieldOverridesPanel: reutiliza BulkTshirtPriceModal TAL CUAL (ya es
// genérico, sin nada específico de camisetas) y el nuevo
// BulkCapCategoryModal (género/color/colección/etiquetas), mismo criterio de
// "override presente vs. ausente", mismas badges. Quién usa este panel
// decide únicamente el valor de referencia que ve cada modal cuando la gorra
// no tiene override todavía (los `fallback*`).
export default function CapFieldOverridesPanel({
  overrides,
  onOverridesChange,
  categories,
  genders,
  tags,
  tagCategoryIds,
  fallbackPrice,
  fallbackStock,
  fallbackGenderIds,
  fallbackColor,
  fallbackColorHex,
  fallbackCategoryIds,
  fallbackTagIds,
}: CapFieldOverridesPanelProps) {
  const [openModal, setOpenModal] = useState<OverrideModal>(null)

  const hasPriceOverride = overrides.price !== undefined
  const hasStockOverride = overrides.stock !== undefined
  const hasDetailsOverride = overrides.categoryIds !== undefined

  function handleSavePrice(price: string) {
    onOverridesChange({ ...overrides, price })
    setOpenModal(null)
  }
  function handleClearPrice() {
    onOverridesChange(omit(overrides, ['price']))
    setOpenModal(null)
  }

  function handleSaveStock(stock: string) {
    onOverridesChange({ ...overrides, stock })
    setOpenModal(null)
  }
  function handleClearStock() {
    onOverridesChange(omit(overrides, ['stock']))
    setOpenModal(null)
  }

  function handleSaveDetails(value: CapDetailsOverrideValue) {
    onOverridesChange({ ...overrides, ...value })
    setOpenModal(null)
  }
  function handleClearDetails() {
    onOverridesChange(omit(overrides, ['genderIds', 'color', 'colorHex', 'categoryIds', 'tagIds']))
    setOpenModal(null)
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => setOpenModal('price')}
          className="text-xs border dark:border-gray-700 rounded-lg px-2 py-1.5 hover:border-black dark:hover:border-gray-300 transition"
        >
          Asignar precio individual
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('stock')}
          className="text-xs border dark:border-gray-700 rounded-lg px-2 py-1.5 hover:border-black dark:hover:border-gray-300 transition"
        >
          Asignar inventario individual
        </button>
        <button
          type="button"
          onClick={() => setOpenModal('details')}
          className="text-xs border dark:border-gray-700 rounded-lg px-2 py-1.5 hover:border-black dark:hover:border-gray-300 transition col-span-2"
        >
          Asignar género, color, colección y etiquetas
        </button>
      </div>

      {(hasPriceOverride || hasStockOverride || hasDetailsOverride) && (
        <div className="flex flex-wrap gap-1">
          {hasPriceOverride && <Badge>Precio individual asignado</Badge>}
          {hasStockOverride && <Badge>Inventario individual asignado</Badge>}
          {hasDetailsOverride && <Badge>Género/color/colección/etiquetas individuales</Badge>}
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

      {openModal === 'stock' && (
        <BulkCapStockModal
          initialValue={overrides.stock ?? fallbackStock}
          hasOverride={hasStockOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSaveStock}
          onClear={handleClearStock}
        />
      )}

      {openModal === 'details' && (
        <BulkCapCategoryModal
          categories={categories}
          genders={genders}
          tags={tags}
          tagCategoryIds={tagCategoryIds}
          initialValue={{
            genderIds: overrides.genderIds ?? fallbackGenderIds,
            color: overrides.color ?? fallbackColor,
            colorHex: overrides.colorHex ?? fallbackColorHex,
            categoryIds: overrides.categoryIds ?? fallbackCategoryIds,
            tagIds: overrides.tagIds ?? fallbackTagIds,
          }}
          hasOverride={hasDetailsOverride}
          onCancel={() => setOpenModal(null)}
          onSave={handleSaveDetails}
          onClear={handleClearDetails}
        />
      )}
    </div>
  )
}
