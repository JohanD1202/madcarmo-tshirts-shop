'use client'

import { Trash2 } from 'lucide-react'
import type { Category, Gender, Promotion, Tag } from '@/types/database'
import BulkTshirtImagesManager, { type DraftImage } from './BulkTshirtImagesManager'
import TshirtFieldOverridesPanel, { type DraftTshirtOverrides } from './TshirtFieldOverridesPanel'
import type { BulkGlobalConfig } from './BulkGlobalConfigForm'

// Reexportado para no romper el punto de importación que ya usaban otros
// archivos de Carga Masiva (ver comentarios en admin_tshirts_bulk_actions.ts/
// admin_tshirts_bulk_types.ts) — la definición real vive en
// TshirtFieldOverridesPanel.tsx, compartida también con BulkEditCard
// (Edición Masiva).
export type { DraftTshirtOverrides }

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

// Tarjeta de una camiseta dentro del lote de Carga Masiva. Nombre,
// descripción e imágenes se editan directamente acá; precio, variantes,
// promoción, categoría, género y etiquetas viven por defecto en
// "Configuración para todas las camisetas" (BulkGlobalConfigForm, sin
// cambios) pero cada uno puede sobrescribirse solo para ESTA camiseta desde
// su propio modal — los botones "Asignar ... individual" y los 4 modales
// viven en TshirtFieldOverridesPanel, compartido con BulkEditCard (Edición
// Masiva) para no duplicar esa lógica en dos archivos.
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
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-400 dark:text-gray-500">Camiseta {index + 1}</span>
        <button
          type="button"
          onClick={onRemove}
          className="text-gray-400 hover:text-red-600 dark:text-gray-500 dark:hover:text-red-500 transition"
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
          Nombre <span className="text-red-600 dark:text-red-400">*</span>
        </label>
        <input
          type="text"
          value={card.name}
          onChange={(e) => onChange({ ...card, name: e.target.value })}
          placeholder="Ej: Camiseta Bad Bunny - Un verano sin ti"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Descripción</label>
        <textarea
          value={card.description}
          onChange={(e) => onChange({ ...card, description: e.target.value })}
          placeholder="Descripción de la camiseta..."
          rows={2}
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
        />
      </div>

      <TshirtFieldOverridesPanel
        overrides={card.overrides}
        onOverridesChange={(overrides) => onChange({ ...card, overrides })}
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        availablePromotions={availablePromotions}
        fallbackPrice={globalConfig.price}
        fallbackVariants={globalConfig.variants}
        fallbackPromotionId={globalConfig.promotionId}
        fallbackCategoryIds={globalConfig.categoryIds}
        fallbackGenderIds={globalConfig.genderIds}
        fallbackTagIds={globalConfig.tagIds}
      />
    </div>
  )
}
