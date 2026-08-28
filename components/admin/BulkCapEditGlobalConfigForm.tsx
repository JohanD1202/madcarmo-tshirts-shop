'use client'

import type { Category, Gender, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { parseVariantStockInput, INVALID_STOCK_ERROR } from '@/lib/stock/variant_stock_input'
import { pruneTagIdsForCategories } from '@/lib/utils/category_tag_filter'
import { visibleTagsForProductType } from '@/lib/utils/product_type_filter'
import CapColorSwatchPicker from './CapColorSwatchPicker'

export type BulkCapEditGlobalConfig = {
  price: { enabled: boolean; value: string }
  stock: { enabled: boolean; value: string }
  details: { enabled: boolean; genderIds: string[]; color: string; colorHex: string; categoryIds: string[]; tagIds: string[] }
  madeToOrder: { enabled: boolean; value: boolean }
}

type BulkCapEditGlobalConfigFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  value: BulkCapEditGlobalConfig
  onChange: (value: BulkCapEditGlobalConfig) => void
}

function ToggleSection({
  label,
  enabled,
  onToggle,
  children,
}: {
  label: string
  enabled: boolean
  onToggle: (enabled: boolean) => void
  children: React.ReactNode
}) {
  return (
    <div className="border-t dark:border-gray-800 pt-6 first:border-t-0 first:pt-0">
      <label className="flex items-center gap-2 cursor-pointer mb-4">
        <input type="checkbox" checked={enabled} onChange={(e) => onToggle(e.target.checked)} />
        <span className="text-sm font-medium">{label}</span>
      </label>
      {enabled && children}
    </div>
  )
}

// "Configuración global" de Edición Masiva de gorras — equivalente reducido
// de BulkEditGlobalConfigForm (camisetas): cada campo es opt-in, el checkbox
// de cada sección decide si se toca o no. Solo 2 secciones (Precio; Género,
// color, colección y etiquetas) porque Gorras no tiene variantes ni
// promoción. Reutiliza los mismos componentes/utils que el resto de la app:
// ChipMultiSelect, CapColorSwatchPicker (mismo swatch grid que CapForm),
// getVisibleTags/pruneTagIdsForCategories.
export default function BulkCapEditGlobalConfigForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  value,
  onChange,
}: BulkCapEditGlobalConfigFormProps) {
  const visibleTags = visibleTagsForProductType(tags, tagCategoryIds, value.details.categoryIds, 'cap')

  function handleCategoryIdsChange(next: string[]) {
    onChange({
      ...value,
      details: {
        ...value.details,
        categoryIds: next,
        tagIds: pruneTagIdsForCategories(tags, tagCategoryIds, next, value.details.tagIds),
      },
    })
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6 flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-lg">Configuración global</h2>
        <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">
          Activa solo los campos que quieras cambiar — se aplicarán a todas las gorras seleccionadas. Los campos que
          dejes apagados no se tocan.
        </p>
      </div>

      <ToggleSection
        label="Precio"
        enabled={value.price.enabled}
        onToggle={(enabled) => onChange({ ...value, price: { ...value.price, enabled } })}
      >
        <input
          type="number"
          value={value.price.value}
          onChange={(e) => onChange({ ...value, price: { ...value.price, value: e.target.value } })}
          onWheel={(e) => e.currentTarget.blur()}
          placeholder="Ej: 79900"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
        />
      </ToggleSection>

      <ToggleSection
        label="Inventario"
        enabled={value.stock.enabled}
        onToggle={(enabled) => onChange({ ...value, stock: { ...value.stock, enabled } })}
      >
        <input
          type="text"
          inputMode="numeric"
          value={value.stock.value}
          onChange={(e) => onChange({ ...value, stock: { ...value.stock, value: e.target.value } })}
          placeholder="Ej: 10"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-3 outline-none focus:ring-2 focus:ring-black text-sm"
        />
        {value.stock.value !== '' && parseVariantStockInput(value.stock.value) === null && (
          <p className="text-xs text-red-600 dark:text-red-400 mt-1">{INVALID_STOCK_ERROR}</p>
        )}
      </ToggleSection>

      <ToggleSection
        label="Género, color, colección y etiquetas"
        enabled={value.details.enabled}
        onToggle={(enabled) => onChange({ ...value, details: { ...value.details, enabled } })}
      >
        <div className="flex flex-col gap-6">
          <div>
            <label className="block text-sm font-medium mb-2">
              Género <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <ChipMultiSelect
              options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
              selectedIds={value.details.genderIds}
              onChange={(genderIds) => onChange({ ...value, details: { ...value.details, genderIds } })}
              singleSelect
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">
              Color <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <CapColorSwatchPicker
              color={value.details.color}
              colorHex={value.details.colorHex}
              onChange={({ color, colorHex }) => onChange({ ...value, details: { ...value.details, color, colorHex } })}
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">
              Colección <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <ChipMultiSelect
              options={categories.map((category) => ({ id: category.id, label: category.name }))}
              selectedIds={value.details.categoryIds}
              onChange={handleCategoryIdsChange}
              singleSelect
            />
          </div>

          {visibleTags.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-2">Etiquetas</label>
              <ChipMultiSelect
                options={visibleTags.map((tag) => ({ id: tag.id, label: tag.name }))}
                selectedIds={value.details.tagIds}
                onChange={(tagIds) => onChange({ ...value, details: { ...value.details, tagIds } })}
              />
            </div>
          )}
        </div>
      </ToggleSection>

      <ToggleSection
        label="Bajo pedido"
        enabled={value.madeToOrder.enabled}
        onToggle={(enabled) => onChange({ ...value, madeToOrder: { ...value.madeToOrder, enabled } })}
      >
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.madeToOrder.value}
            onChange={(e) => onChange({ ...value, madeToOrder: { ...value.madeToOrder, value: e.target.checked } })}
            className="rounded"
          />
          Marcar como bajo pedido (desmarcar = quitar bajo pedido)
        </label>
      </ToggleSection>
    </div>
  )
}
