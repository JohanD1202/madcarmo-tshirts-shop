'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Tshirt } from '@/types/database'
import TshirtImagesManager from './TshirtImagesManager'

export type BulkEditDraft = { name: string; description: string }

type BulkEditCardProps = {
  tshirt: Tshirt
  draft: BulkEditDraft
  onDraftChange: (next: BulkEditDraft) => void
}

// Fila expandible de una camiseta dentro de "Configuración individual"
// (Edición Masiva) — colapsada muestra lo esencial (miniatura, nombre,
// precio) para que la pantalla siga siendo manejable con muchas camisetas
// seleccionadas; expandida permite editar nombre/descripción y reutiliza
// TshirtImagesManager TAL CUAL — el mismo componente del CRUD individual
// (ver /admin/camisetas/[id]) — para imagen principal e imágenes
// secundarias. Como la camiseta ya existe en la base de datos (a diferencia
// de Carga Masiva, donde todavía no existía la fila), no hace falta ninguna
// versión "borrador": los cambios de imagen persisten de inmediato, igual
// que en la edición individual, sin esperar al botón "Guardar cambios" de
// esta pantalla (que solo agrupa nombre/descripción/configuración global).
export default function BulkEditCard({ tshirt, draft, onDraftChange }: BulkEditCardProps) {
  const [expanded, setExpanded] = useState(false)
  const mainImage = tshirt.image[0] ?? null

  return (
    <div className="bg-white rounded-2xl border overflow-hidden">
      <button
        type="button"
        onClick={() => setExpanded((prev) => !prev)}
        className="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-gray-50 transition"
      >
        {mainImage ? (
          <Image src={mainImage.url} alt="" width={40} height={40} className="w-10 h-10 object-cover rounded-lg shrink-0" />
        ) : (
          <div className="w-10 h-10 bg-gray-100 rounded-lg shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{draft.name || tshirt.name}</p>
          <p className="text-xs text-gray-400">${tshirt.price.toLocaleString('es-CO')}</p>
        </div>
        {expanded ? <ChevronUp size={16} className="text-gray-400 shrink-0" /> : <ChevronDown size={16} className="text-gray-400 shrink-0" />}
      </button>

      {expanded && (
        <div className="border-t px-4 py-4 flex flex-col gap-4">
          <TshirtImagesManager tshirtId={tshirt.id} images={tshirt.image} />

          <div>
            <label className="block text-xs font-medium mb-1">
              Nombre <span className="text-red-600">*</span>
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => onDraftChange({ ...draft, name: e.target.value })}
              className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Descripción</label>
            <textarea
              value={draft.description}
              onChange={(e) => onDraftChange({ ...draft, description: e.target.value })}
              rows={2}
              className="w-full border rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
            />
          </div>
        </div>
      )}
    </div>
  )
}
