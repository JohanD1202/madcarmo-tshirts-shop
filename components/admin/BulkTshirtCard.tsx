'use client'

import { Trash2 } from 'lucide-react'
import BulkTshirtImagesManager, { type DraftImage } from './BulkTshirtImagesManager'

export type DraftTshirtCard = {
  tshirtId: string
  images: DraftImage[]
  name: string
  description: string
}

type BulkTshirtCardProps = {
  index: number
  card: DraftTshirtCard
  onChange: (next: DraftTshirtCard) => void
  onRemove: () => void
}

// Tarjeta de una camiseta dentro del lote de Carga Masiva. A propósito solo
// expone nombre, descripción e imágenes — precio, categoría, género,
// etiquetas, variantes y promoción NO son editables acá: viven en
// "Configuración para todas las camisetas" (ver BulkGlobalConfigForm) y se
// combinan con esto recién al guardar (ver createTshirtsBulkAction). Igual
// que el CRUD individual, cualquier otro campo se ajusta después desde
// /admin/camisetas/{id}.
export default function BulkTshirtCard({ index, card, onChange, onRemove }: BulkTshirtCardProps) {
  return (
    <div className="bg-white rounded-2xl border p-4 flex flex-col gap-4">
      <div className="flex items-center justify-between">
        <span className="text-xs font-medium text-gray-400">Camiseta {index + 1}</span>
        <button
          type="button"
          onClick={onRemove}
          className="text-gray-400 hover:text-red-600 transition"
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
          Nombre <span className="text-red-600">*</span>
        </label>
        <input
          type="text"
          value={card.name}
          onChange={(e) => onChange({ ...card, name: e.target.value })}
          placeholder="Ej: Camiseta Bad Bunny - Un verano sin ti"
          className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
        />
      </div>

      <div>
        <label className="block text-xs font-medium mb-1">
          Descripción <span className="text-red-600">*</span>
        </label>
        <textarea
          value={card.description}
          onChange={(e) => onChange({ ...card, description: e.target.value })}
          placeholder="Descripción de la camiseta..."
          rows={2}
          className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
        />
      </div>
    </div>
  )
}
