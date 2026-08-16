'use client'

import { Trash2 } from 'lucide-react'
import type { Gender } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import BulkCapImagesManager, { type DraftImage } from './BulkCapImagesManager'

export type DraftCapCard = {
  capId: string
  images: DraftImage[]
  name: string
  description: string
  // Precio y género son campos DIRECTOS de la tarjeta, no un override sobre
  // una "configuración global" (a diferencia de BulkTshirtCard/
  // DraftTshirtOverrides): con solo esos dos campos variables no amerita esa
  // indirección — ver comentario en BulkCapForm.tsx.
  price: string
  genderId: string
}

type BulkCapCardProps = {
  index: number
  card: DraftCapCard
  genders: Gender[]
  onChange: (next: DraftCapCard) => void
  onRemove: () => void
}

// Tarjeta de una gorra dentro del lote de Carga Masiva — mismo rol que
// BulkTshirtCard, pero sin TshirtFieldOverridesPanel: nombre, descripción,
// imágenes, precio y género se editan todos directamente acá.
export default function BulkCapCard({ index, card, genders, onChange, onRemove }: BulkCapCardProps) {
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

      <div className="grid grid-cols-2 gap-3">
        <div>
          <label className="block text-xs font-medium mb-1">
            Precio (COP) <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <input
            type="number"
            value={card.price}
            onChange={(e) => onChange({ ...card, price: e.target.value })}
            onWheel={(e) => e.currentTarget.blur()}
            placeholder="Ej: 79900"
            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
          />
        </div>

        <div>
          <label className="block text-xs font-medium mb-1">
            Género <span className="text-red-600 dark:text-red-400">*</span>
          </label>
          <ChipMultiSelect
            options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
            selectedIds={card.genderId ? [card.genderId] : []}
            onChange={(ids) => onChange({ ...card, genderId: ids[0] ?? '' })}
            singleSelect
          />
        </div>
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
    </div>
  )
}
