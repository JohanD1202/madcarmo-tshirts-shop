'use client'

import type { Category, Gender, Promotion, Tag } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import { getVisibleTags, pruneTagIdsForCategories } from '@/lib/utils/category_tag_filter'
import BulkVariantsPicker, { type DraftVariant } from './BulkVariantsPicker'
import BulkPromotionsPicker from './BulkPromotionsPicker'

export type BulkEditGlobalConfig = {
  price: { enabled: boolean; value: string }
  category: { enabled: boolean; categoryIds: string[]; genderIds: string[]; tagIds: string[] }
  variants: { enabled: boolean; value: DraftVariant[] }
  promotion: { enabled: boolean; value: string | null }
  // Opt-in como el resto: si enabled, todas las camisetas seleccionadas
  // quedan con made_to_order = value.
  madeToOrder: { enabled: boolean; value: boolean }
}

type BulkEditGlobalConfigFormProps = {
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  availablePromotions: Promotion[]
  value: BulkEditGlobalConfig
  onChange: (value: BulkEditGlobalConfig) => void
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

// "Configuración global" de Edición Masiva: a diferencia de la de Carga
// Masiva (BulkGlobalConfigForm, obligatoria porque no hay un valor "actual"
// del que partir al crear), acá cada campo es opt-in — el checkbox de cada
// sección decide si se toca o no. Reutiliza exactamente los mismos
// componentes/utils que ya usa el resto de la app: ChipMultiSelect (mismo
// que TshirtForm/BulkGlobalConfigForm), getVisibleTags/pruneTagIdsForCategories
// (mismo filtrado etiqueta↔categoría), BulkVariantsPicker y
// BulkPromotionsPicker (los mismos pickers en borrador que ya usa Carga
// Masiva, sin tocarlos) — no hay ningún selector nuevo.
export default function BulkEditGlobalConfigForm({
  categories,
  genders,
  tags,
  tagCategoryIds,
  availablePromotions,
  value,
  onChange,
}: BulkEditGlobalConfigFormProps) {
  const visibleTags = getVisibleTags(tags, tagCategoryIds, value.category.categoryIds)

  function handleCategoryIdsChange(next: string[]) {
    onChange({
      ...value,
      category: {
        ...value.category,
        categoryIds: next,
        tagIds: pruneTagIdsForCategories(tags, tagCategoryIds, next, value.category.tagIds),
      },
    })
  }

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-6 flex flex-col gap-6">
      <div>
        <h2 className="font-semibold text-lg">Configuración global</h2>
        <p className="text-sm text-gray-700 dark:text-gray-200 mt-1">
          Activa solo los campos que quieras cambiar — se aplicarán a todas las camisetas seleccionadas. Los campos
          que dejes apagados no se tocan.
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
        label="Género, colección y etiquetas"
        enabled={value.category.enabled}
        onToggle={(enabled) => onChange({ ...value, category: { ...value.category, enabled } })}
      >
        <div className="flex flex-col gap-6">
          <div>
            <label className="block text-sm font-medium mb-2">
              Género <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <ChipMultiSelect
              options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
              selectedIds={value.category.genderIds}
              onChange={(genderIds) => onChange({ ...value, category: { ...value.category, genderIds } })}
              singleSelect
            />
          </div>

          <div>
            <label className="block text-sm font-medium mb-2">
              Colección <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <ChipMultiSelect
              options={categories.map((category) => ({ id: category.id, label: category.name }))}
              selectedIds={value.category.categoryIds}
              onChange={handleCategoryIdsChange}
              singleSelect
            />
          </div>

          {visibleTags.length > 0 && (
            <div>
              <label className="block text-sm font-medium mb-2">Etiquetas</label>
              <ChipMultiSelect
                options={visibleTags.map((tag) => ({ id: tag.id, label: tag.name }))}
                selectedIds={value.category.tagIds}
                onChange={(tagIds) => onChange({ ...value, category: { ...value.category, tagIds } })}
              />
            </div>
          )}
        </div>
      </ToggleSection>

      <ToggleSection
        label="Variantes"
        enabled={value.variants.enabled}
        onToggle={(enabled) => onChange({ ...value, variants: { ...value.variants, enabled } })}
      >
        <BulkVariantsPicker
          value={value.variants.value}
          onChange={(variants) => onChange({ ...value, variants: { ...value.variants, value: variants } })}
        />
      </ToggleSection>

      <ToggleSection
        label="Promoción"
        enabled={value.promotion.enabled}
        onToggle={(enabled) => onChange({ ...value, promotion: { ...value.promotion, enabled } })}
      >
        <BulkPromotionsPicker
          availablePromotions={availablePromotions}
          value={value.promotion.value}
          onChange={(promotionId) => onChange({ ...value, promotion: { ...value.promotion, value: promotionId } })}
        />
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
