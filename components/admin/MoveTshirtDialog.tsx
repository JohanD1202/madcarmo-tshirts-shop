'use client'

import { useState } from 'react'

type MoveTshirtDialogProps = {
  open: boolean
  name: string
  currentPosition: number
  totalCount: number
  pending?: boolean
  error?: string
  onCancel: () => void
  onConfirm: (position: number) => void
}

// Mecanismo de reorden "cross-page": en vez de arrastrar una fila a través
// de la paginación (frágil, requiere mantener vivo el drag mientras cambia
// de página), el admin escribe directamente la posición destino dentro del
// catálogo completo. Ver reorderTshirtsSubset/moveTshirtToPosition en
// lib/services/tshirts_service.ts.
export default function MoveTshirtDialog({
  open,
  name,
  currentPosition,
  totalCount,
  pending = false,
  error,
  onCancel,
  onConfirm,
}: MoveTshirtDialogProps) {
  const [position, setPosition] = useState(currentPosition)
  // Ajuste de estado durante el render (no en un useEffect, ver
  // https://react.dev/learn/you-might-not-need-an-effect#adjusting-some-state-when-a-prop-changes):
  // cada vez que el diálogo se abre, el input parte de la posición actual de
  // esta camiseta.
  const [prevOpen, setPrevOpen] = useState(open)
  if (open !== prevOpen) {
    setPrevOpen(open)
    if (open) setPosition(currentPosition)
  }

  if (!open) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
    >
      <div className="bg-white dark:bg-gray-900 rounded-2xl shadow-lg w-full max-w-sm p-6">
        <h2 className="text-lg font-semibold">Mover &quot;{name}&quot;</h2>

        {error && <p className="text-sm text-red-600 dark:text-red-400 mt-2">{error}</p>}

        <div className="mt-4">
          <label className="block text-sm font-medium mb-2">Posición</label>
          <input
            type="number"
            min={1}
            max={totalCount}
            value={position}
            onChange={(e) => setPosition(Number(e.target.value))}
            className="w-full border dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 rounded-lg px-4 py-2 outline-none focus:ring-2 focus:ring-black text-sm"
          />
          <p className="text-xs text-gray-400 dark:text-gray-500 mt-2">De 1 a {totalCount}.</p>
        </div>

        <div className="flex justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={onCancel}
            disabled={pending}
            className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => onConfirm(position)}
            disabled={pending || position < 1 || position > totalCount}
            className="px-4 py-2 rounded-lg text-sm text-white bg-black hover:bg-gray-800 transition disabled:opacity-50"
          >
            {pending ? 'Moviendo...' : 'Mover'}
          </button>
        </div>
      </div>
    </div>
  )
}
