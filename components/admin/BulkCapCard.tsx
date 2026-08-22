'use client'

import { Trash2 } from 'lucide-react'
import type { Category, Gender, Tag } from '@/types/database'
import BulkCapImagesManager, { type DraftImage } from './BulkCapImagesManager'
import CapFieldOverridesPanel, { type DraftCapOverrides } from './CapFieldOverridesPanel'
import type { BulkCapGlobalConfig } from './BulkCapGlobalConfigForm'

// Reexportado para no romper el punto de importación que ya usaban otros
// archivos de Carga Masiva de gorras — la definición real vive en
// CapFieldOverridesPanel.tsx, compartida también con BulkEditCapCard
// (Edición Masiva). Mismo criterio que DraftTshirtOverrides en
// BulkTshirtCard.tsx.
export type { DraftCapOverrides }

export type DraftCapCard = {
  capId: string
  images: DraftImage[]
  name: string
  description: string
  overrides: DraftCapOverrides
}

type BulkCapCardProps = {
  index: number
  card: DraftCapCard
  categories: Category[]
  genders: Gender[]
  tags: Tag[]
  tagCategoryIds: Record<string, string[]>
  globalConfig: BulkCapGlobalConfig
  onChange: (next: DraftCapCard) => void
  onRemove: () => void
}

// Tarjeta de una gorra dentro del lote de Carga Masiva — mismo rol que
// BulkTshirtCard: nombre, descripción e imágenes se editan directamente acá;
// precio, género, color, colección y etiquetas viven por defecto en
// "Configuración para todas las gorras" (BulkCapGlobalConfigForm) pero cada
// uno puede sobrescribirse solo para ESTA gorra desde su propio modal — los
// botones "Asignar ... individual" y los 2 modales viven en
// CapFieldOverridesPanel, compartido con BulkEditCapCard (Edición Masiva).
export default function BulkCapCard({
  index,
  card,
  categories,
  genders,
  tags,
  tagCategoryIds,
  globalConfig,
  onChange,
  onRemove,
}: BulkCapCardProps) {
  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-400 dark:text-gray-500">Gorra {index + 1}</span>
        <button
          type="button"
          onClick={onRemove}
          className="text-gray-400 hover:text-red-600 dark:text-gray-500 dark:hover:text-red-500 transition"
          title="Quitar del lote"
        >
          <Trash2 size={14} />
        </button>
      </div>

      <BulkCapImagesManager
        capId={card.capId}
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
          placeholder="Ej: Gorra Bad Bunny - Un verano sin ti"
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">Descripción</label>
        <textarea
          value={card.description}
          onChange={(e) => onChange({ ...card, description: e.target.value })}
          placeholder="Descripción de la gorra..."
          rows={2}
          className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
        />
      </div>

      <CapFieldOverridesPanel
        overrides={card.overrides}
        onOverridesChange={(overrides) => onChange({ ...card, overrides })}
        categories={categories}
        genders={genders}
        tags={tags}
        tagCategoryIds={tagCategoryIds}
        fallbackPrice={globalConfig.price}
        fallbackStock={globalConfig.stock}
        fallbackGenderIds={globalConfig.genderIds}
        fallbackColor={globalConfig.color}
        fallbackColorHex={globalConfig.colorHex}
        fallbackCategoryIds={globalConfig.categoryIds}
        fallbackTagIds={globalConfig.tagIds}
      />
    </div>
  )
}
