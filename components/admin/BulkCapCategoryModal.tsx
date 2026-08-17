'use client'

import { useState } from 'react'
import type { Category, Gender, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { getVisibleTags, pruneTagIdsForCategories } from '@/lib/utils/category_tag_filter'
import CapColorSwatchPicker from './CapColorSwatchPicker'
import Modal from './Modal'

export type CapDetailsOverrideValue = {
  genderIds: string[]
  color: string
  colorHex: string
  categoryIds: string[]
  tagIds: string[]
}

type BulkCapCategoryModalProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  initialValue: CapDetailsOverrideValue
  hasOverride: boolean
  onCancel: () => void
  onSave: (value: CapDetailsOverrideValue) => void
  onClear: () => void
}

// Solo etiquetas que (a) pertenecen a alguna de las colecciones elegidas y
// (b) declaran product_type 'cap' o 'both' — mismo criterio que
// visibleCapTags en CapForm.tsx (no se toca ese archivo, esto es una copia
// local para no depender de un helper no exportado).
function visibleCapTags(tags: Tag[], tagCategoryIds: Record<string, string[]>, categoryIds: string[]): Tag[] {
  return getVisibleTags(tags, tagCategoryIds, categoryIds).filter(
    (tag) => tag.product_type === 'cap' || tag.product_type === 'both'
  )
}

// Modal de override individual de género/color/colección/etiquetas para una
// tarjeta de Carga o Edición Masiva de gorras — equivalente de
// BulkTshirtCategoryModal, pero con el selector de color de CapForm en vez
// de las variantes (Gorras no tiene variantes) y colección ya de por sí
// single-select (igual que camisetas). Los 4 campos van en el MISMO modal
// porque dependen entre sí (sin colección no hay etiquetas visibles, y el
// color es un campo obligatorio propio de cada gorra) — guardar aquí los fija
// juntos como override de ESTA gorra.
//
// BulkCapCard/BulkEditCapCard solo montan este componente mientras el modal
// está abierto (ver comentario equivalente en BulkTshirtPriceModal) — evita
// sincronizar `initialValue` con un useEffect.
export default function BulkCapCategoryModal({
  categories,
  genders,
  tags,
  tagCategoryIds,
  initialValue,
  hasOverride,
  onCancel,
  onSave,
  onClear,
}: BulkCapCategoryModalProps) {
  const [genderIds, setGenderIds] = useState<string[]>(initialValue.genderIds)
  const [color, setColor] = useState(initialValue.color)
  const [colorHex, setColorHex] = useState(initialValue.colorHex)
  const [categoryIds, setCategoryIds] = useState<string[]>(initialValue.categoryIds)
  const [tagIds, setTagIds] = useState<string[]>(initialValue.tagIds)
  const [error, setError] = useState('')

  const visibleTags = visibleCapTags(tags, tagCategoryIds, categoryIds)

  function handleCategoryIdsChange(next: string[]) {
    setCategoryIds(next)
    setTagIds((prev) => pruneTagIdsForCategories(tags, tagCategoryIds, next, prev))
  }

  function handleSave() {
    if (genderIds.length === 0) return setError('Selecciona un género')
    if (!colorHex || !color.trim()) return setError('Selecciona un color')
    if (categoryIds.length === 0) return setError('Selecciona una colección')
    onSave({ genderIds, color: color.trim(), colorHex, categoryIds, tagIds })
  }

  return (
    <Modal
      open
      title="Género, color, colección y etiquetas individuales"
      size="lg"
      onClose={onCancel}
      footer={
        <>
          {hasOverride && (
            <button
              type="button"
              onClick={onClear}
              className="mr-auto px-4 py-2 rounded-lg text-sm text-gray-500 dark:text-gray-400 hover:text-black dark:hover:text-gray-100 transition"
            >
              Usar configuración global
            </button>
          )}
          <button type="button" onClick={onCancel} className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition">
            Cancelar
          </button>
          <button type="button" onClick={handleSave} className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition">
            Guardar
          </button>
        </>
      }
    >
      {error && <p className="text-sm text-red-600 dark:text-red-400 mb-3">{error}</p>}
      <div className="flex flex-col gap-6">
        <div>
          <label className="block text-sm font-medium mb-2">
            Género <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <ChipMultiSelect
            options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
            selectedIds={genderIds}
            onChange={setGenderIds}
            singleSelect
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Color <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <CapColorSwatchPicker
            color={color}
            colorHex={colorHex}
            onChange={({ color: nextColor, colorHex: nextColorHex }) => {
              setColor(nextColor)
              setColorHex(nextColorHex)
            }}
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Colección <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={categoryIds}
            onChange={handleCategoryIdsChange}
            singleSelect
          />
        </div>

        {visibleTags.length > 0 && (
          <div>
            <label className="block text-sm font-medium mb-2">Etiquetas</label>
            <ChipMultiSelect
              options={visibleTags.map((tag) => ({ id: tag.id, label: tag.name }))}
              selectedIds={tagIds}
              onChange={setTagIds}
            />
          </div>
        )}
      </div>
    </Modal>
  )
}
