'use client'

import type { Category, Gender, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { getVisibleTags, pruneTagIdsForCategories } from '@/lib/utils/category_tag_filter'
import CapColorSwatchPicker from './CapColorSwatchPicker'

export type BulkCapGlobalConfig = {
  price: string
  genderIds: string[]
  color: string
  colorHex: string
  categoryIds: string[]
  tagIds: string[]
}

type BulkCapGlobalConfigFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  value: BulkCapGlobalConfig
  onChange: (value: BulkCapGlobalConfig) => void
}

// Solo etiquetas que (a) pertenecen a alguna de las colecciones elegidas y
// (b) declaran product_type 'cap' o 'both' — mismo criterio que
// visibleCapTags en CapForm.tsx (copia local, ver BulkCapCategoryModal).
function visibleCapTags(tags: Tag[], tagCategoryIds: Record<string, string[]>, categoryIds: string[]): Tag[] {
  return getVisibleTags(tags, tagCategoryIds, categoryIds).filter(
    (tag) => tag.product_type === 'cap' || tag.product_type === 'both'
  )
}

// "Configuración para todas las gorras" de Carga Masiva — equivalente
// reducido de BulkGlobalConfigForm (camisetas): precio, género, color y
// colección son obligatorios (toda gorra nueva necesita estos 4 campos,
// igual que CapForm); etiquetas es el único opcional. Sin variantes ni
// promoción (Gorras no tiene esos campos). Reutiliza los mismos componentes/
// validaciones que el CRUD individual — ChipMultiSelect, CapColorSwatchPicker
// (mismo swatch grid que CapForm), getVisibleTags/pruneTagIdsForCategories.
export default function BulkCapGlobalConfigForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  value,
  onChange,
}: BulkCapGlobalConfigFormProps) {
  const visibleTags = visibleCapTags(tags, tagCategoryIds, value.categoryIds)

  function handleCategoryIdsChange(next: string[]) {
    onChange({
      ...value,
      categoryIds: next,
      tagIds: pruneTagIdsForCategories(tags, tagCategoryIds, next, value.tagIds),
    })
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6 flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-lg">Configuración para todas las gorras</h2>
        <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">
          Se aplica a todas las gorras de este lote. Nombre, descripción e imágenes se editan por gorra más arriba;
          cualquier campo individual se puede sobrescribir desde los botones de cada tarjeta.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
        <div>
          <label className="block text-sm font-medium mb-2">
            Precio (COP) <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <input
            type="number"
            value={value.price}
            onChange={(e) => onChange({ ...value, price: e.target.value })}
            onWheel={(e) => e.currentTarget.blur()}
            placeholder="Ej: 79900"
            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        </div>

        <div>
          <label className="block text-sm font-medium mb-2">
            Género <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <ChipMultiSelect
            options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
            selectedIds={value.genderIds}
            onChange={(genderIds) => onChange({ ...value, genderIds })}
            singleSelect
          />
        </div>
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Color <span className="text-red-600 dark:text-red-400">*</span>
        </label>
        <CapColorSwatchPicker
          color={value.color}
          colorHex={value.colorHex}
          onChange={({ color, colorHex }) => onChange({ ...value, color, colorHex })}
        />
      </div>

      <div>
        <label className="block text-sm font-medium mb-2">
          Colección <span className="text-red-600 dark:text-red-400">*</span>
        </label>
        {categories.length === 0 ? (
          <p className="text-sm text-gray-400 dark:text-gray-500">No existen colecciones creadas aún.</p>
        ) : (
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={value.categoryIds}
            onChange={handleCategoryIdsChange}
            singleSelect
          />
        )}
      </div>

      {visibleTags.length > 0 && (
        <div>
          <label className="block text-sm font-medium mb-2">Etiquetas</label>
          <ChipMultiSelect
            options={visibleTags.map((tag) => ({ id: tag.id, label: tag.name }))}
            selectedIds={value.tagIds}
            onChange={(tagIds) => onChange({ ...value, tagIds })}
          />
        </div>
      )}
    </div>
  )
}
