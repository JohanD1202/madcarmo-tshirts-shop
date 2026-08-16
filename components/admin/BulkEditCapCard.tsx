'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ChevronDown, ChevronUp } from 'lucide-react'
import type { Cap, Gender } from '@/types/database'
import ChipMultiSelect from '@/components/ui/ChipMultiSelect'
import CapImagesManager from './CapImagesManager'
import TshirtReferenceBadge from '@/components/ui/TshirtReferenceBadge'

export type BulkEditCapDraft = { name: string; description: string; price: string; genderId: string }

type BulkEditCapCardProps = {
  cap: Cap
  draft: BulkEditCapDraft
  onDraftChange: (next: BulkEditCapDraft) => void
  genders: Gender[]
}

// Fila expandible de una gorra dentro de "Configuración individual" (Edición
// Masiva) — mismo rol que BulkEditCard, sin TshirtFieldOverridesPanel: cada
// campo (nombre, descripción, precio, género) se edita directamente acá, sin
// indirección de "configuración global + override" (ver comentario en
// BulkEditCapForm.tsx). Reutiliza CapImagesManager TAL CUAL — la gorra ya
// existe, así que las imágenes persisten de inmediato, igual que en la
// edición individual.
export default function BulkEditCapCard({ cap, draft, onDraftChange, genders }: BulkEditCapCardProps) {
  const [expanded, setExpanded] = useState(false)
  const mainImage = cap.cap_images[0] ?? null

  return (
    <div className="bg-white dark:bg-gray-900 rounded-2xl border dark:border-gray-800 overflow-hidden">
      <div
        role="button"
        tabIndex={0}
        onClick={() => setExpanded((prev) => !prev)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault()
            setExpanded((prev) => !prev)
          }
        }}
        className="w-full flex items-center gap-4 px-4 py-3 text-left hover:bg-gray-50 dark:hover:bg-gray-800 transition cursor-pointer"
      >
        {mainImage ? (
          <Image src={mainImage.url} alt="" width={40} height={40} className="w-10 h-10 object-cover rounded-lg shrink-0" />
        ) : (
          <div className="w-10 h-10 bg-gray-100 dark:bg-gray-800 rounded-lg shrink-0" />
        )}
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium truncate">{draft.name || cap.name}</p>
          <div className="flex items-center gap-2 text-xs text-gray-400 dark:text-gray-500">
            <span className="font-bold">${cap.price.toLocaleString('es-CO')}</span>
            <span>·</span>
            <TshirtReferenceBadge reference={cap.reference} />
          </div>
        </div>
        {expanded ? <ChevronUp size={16} className="text-gray-400 dark:text-gray-500 shrink-0" /> : <ChevronDown size={16} className="text-gray-400 dark:text-gray-500 shrink-0" />}
      </div>

      {expanded && (
        <div className="border-t dark:border-gray-800 px-4 py-4 flex flex-col gap-4">
          <CapImagesManager capId={cap.id} images={cap.cap_images} />

          <div>
            <label className="block text-xs font-medium mb-1">
              Nombre <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <input
              type="text"
              value={draft.name}
              onChange={(e) => onDraftChange({ ...draft, name: e.target.value })}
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
                value={draft.price}
                onChange={(e) => onDraftChange({ ...draft, price: e.target.value })}
                onWheel={(e) => e.currentTarget.blur()}
                className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none"
              />
            </div>
            <div>
              <label className="block text-xs font-medium mb-1">
                Género <span className="text-red-600 dark:text-red-400">*</span>
              </label>
              <ChipMultiSelect
                options={genders.map((gender) => ({ id: gender.id, label: gender.name }))}
                selectedIds={draft.genderId ? [draft.genderId] : []}
                onChange={(ids) => onDraftChange({ ...draft, genderId: ids[0] ?? '' })}
                singleSelect
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium mb-1">Descripción</label>
            <textarea
              value={draft.description}
              onChange={(e) => onDraftChange({ ...draft, description: e.target.value })}
              rows={2}
              className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-3 py-2 outline-none focus:ring-2 focus:ring-black text-sm resize-none"
            />
          </div>
        </div>
      )}
    </div>
  )
}
