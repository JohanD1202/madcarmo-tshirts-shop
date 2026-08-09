'use client'

import { useState } from 'react'
import type { Category, Gender, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { getVisibleTags, pruneTagIdsForCategories } from '@/lib/utils/category_tag_filter'
import Modal from './Modal'

export type CategoryOverrideValue = { categoryIds: string[]; genderIds: string[]; tagIds: string[] }

type BulkTshirtCategoryModalProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  initialValue: CategoryOverrideValue
  hasOverride: boolean
  onCancel: () => void
  onSave: (value: CategoryOverrideValue) => void
  onClear: () => void
}

// Modal de override individual de categoría/género/etiquetas para una
// tarjeta de Carga Masiva. Categoría, género y etiquetas van en el MISMO
// modal (a diferencia de precio/variantes/promoción, que tienen cada uno el
// suyo) porque dependen entre sí — misma política que ya usan TshirtForm y
// BulkGlobalConfigForm: sin categoría no hay etiquetas visibles, y cambiar
// la categoría desmarca las etiquetas que dejen de pertenecerle
// (getVisibleTags/pruneTagIdsForCategories, mismos utils que esos dos
// formularios). Reutiliza ChipMultiSelect tal cual. Guardar aquí fija los
// tres campos juntos como override de ESTA camiseta.
//
// BulkTshirtCard solo monta este componente mientras el modal está abierto
// (ver comentario equivalente en BulkTshirtPriceModal) — evita sincronizar
// `initialValue` con un useEffect.
export default function BulkTshirtCategoryModal({
  categories,
  genders,
  tags,
  tagCategoryIds,
  initialValue,
  hasOverride,
  onCancel,
  onSave,
  onClear,
}: BulkTshirtCategoryModalProps) {
  const [categoryIds, setCategoryIds] = useState<string[]>(initialValue.categoryIds)
  const [genderIds, setGenderIds] = useState<string[]>(initialValue.genderIds)
  const [tagIds, setTagIds] = useState<string[]>(initialValue.tagIds)
  const [error, setError] = useState('')

  const visibleTags = getVisibleTags(tags, tagCategoryIds, categoryIds)

  function handleCategoryIdsChange(next: string[]) {
    setCategoryIds(next)
    setTagIds((prev) => pruneTagIdsForCategories(tags, tagCategoryIds, next, prev))
  }

  function handleSave() {
    if (categoryIds.length === 0) return setError('Selecciona una colección')
    if (genderIds.length === 0) return setError('Selecciona un género')
    onSave({ categoryIds, genderIds, tagIds })
  }

  return (
    <Modal
      open
      title="Género, colección y etiquetas individuales"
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
