'use client'

import type { Category, Gender, Promotion, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { getVisibleTags, pruneTagIdsForCategories } from '@/lib/utils/category_tag_filter'
import BulkVariantsPicker, { type DraftVariant } from './BulkVariantsPicker'
import BulkPromotionsPicker from './BulkPromotionsPicker'

export type BulkGlobalConfig = {
  price: string
  categoryIds: string[]
  genderIds: string[]
  tagIds: string[]
  variants: DraftVariant[]
  promotionId: string | null
  // Se aplican a TODAS las camisetas del lote, igual que el resto de la
  // config global. Independientes entre sí (ver CapForm/TshirtForm).
  isVisible: boolean
  madeToOrder: boolean
}

type BulkGlobalConfigFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  value: BulkGlobalConfig
  onChange: (value: BulkGlobalConfig) => void
}

// "Configuración para todas las camisetas": precio, categoría, género,
// etiquetas, variantes y promoción, compartidos por TODAS las camisetas del
// lote (ver BulkTshirtForm/createTshirtsBulkAction). Reutiliza exactamente
// los mismos componentes/validaciones que el CRUD individual —
// ChipMultiSelect (igual que TshirtForm), getVisibleTags/pruneTagIdsForCategories
// (mismo filtrado etiqueta↔categoría que TshirtForm), BulkVariantsPicker
// (mismos ColorPickerModal/SIZE_ORDER que TshirtVariantsManager) y
// BulkPromotionsPicker (mismo formatDiscount que TshirtPromotionsPanel) — no
// hay lógica nueva acá, solo se aplica a N camisetas en vez de una sola.
export default function BulkGlobalConfigForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  value,
  onChange,
}: BulkGlobalConfigFormProps) {
  const visibleTags = getVisibleTags(tags, tagCategoryIds, value.categoryIds)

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
        <h2 className="font-semibold text-lg">Configuración para todas las camisetas</h2>
        <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">
          Se aplica a todas las camisetas de este lote. Nombre, descripción e imágenes se editan por camiseta más
          arriba; cualquier otro campo individual se ajusta después desde la edición de cada camiseta.
        </p>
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
            Colección <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <ChipMultiSelect
            options={categories.map((category) => ({ id: category.id, label: category.name }))}
            selectedIds={value.categoryIds}
            onChange={handleCategoryIdsChange}
            singleSelect
          />
        </div>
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

      <div className="flex flex-col gap-2">
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.isVisible}
            onChange={(e) => onChange({ ...value, isVisible: e.target.checked })}
            className="rounded"
          />
          Visible en la tienda
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={value.madeToOrder}
            onChange={(e) => onChange({ ...value, madeToOrder: e.target.checked })}
            className="rounded"
          />
          Bajo pedido
        </label>
      </div>

      <div className="border-t dark:border-gray-800 pt-6">
        <BulkVariantsPicker value={value.variants} onChange={(variants) => onChange({ ...value, variants })} />
      </div>

      <div className="border-t dark:border-gray-800 pt-6">
        <BulkPromotionsPicker
          availablePromotions={availablePromotions}
          value={value.promotionId}
          onChange={(promotionId) => onChange({ ...value, promotionId })}
        />
      </div>
    </div>
  )
}
