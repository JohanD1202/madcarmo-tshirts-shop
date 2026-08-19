'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { deleteCapAction, toggleCapVisibilityAction } from '@/lib/actions/admin_caps_actions'
import { resolveBulkVisibilityAction } from '@/lib/utils/tshirt_visibility'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type SelectableCap = { id: string; is_visible: boolean }

type BulkCapActionsBarProps = {
  selectedCaps: SelectableCap[]
  editHref: string
  onCancel: () => void
  onDeleted: () => void
}

// Mismo componente que BulkTshirtActionsBar (ver ese componente para el
// razonamiento completo), apuntando a las Server Actions de gorras.
// resolveBulkVisibilityAction (lib/utils/tshirt_visibility.ts) ya es
// genérico sobre cualquier `{ is_visible }[]` — se reutiliza tal cual, sin
// ninguna versión "de gorras".
export default function BulkCapActionsBar({ selectedCaps, editHref, onCancel, onDeleted }: BulkCapActionsBarProps) {
  const router = useRouter()
  const selectedIds = selectedCaps.map((cap) => cap.id)

  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  const [visibilityConfirmOpen, setVisibilityConfirmOpen] = useState(false)
  const [visibilityError, setVisibilityError] = useState('')
  const [isVisibilityPending, startVisibilityTransition] = useTransition()

  const visibilityAction = resolveBulkVisibilityAction(selectedCaps)

  function handleDelete() {
    setError('')
    startTransition(async () => {
      const results = await Promise.all(selectedIds.map((id) => deleteCapAction(id)))
      const firstError = results.find((result) => result.error)

      setConfirmOpen(false)
      router.refresh()

      if (firstError?.error) {
        setError(firstError.error)
        return
      }

      onDeleted()
    })
  }

  function handleBulkVisibility() {
    if (!visibilityAction) return
    const nextVisible = visibilityAction === 'show'

    setVisibilityError('')
    startVisibilityTransition(async () => {
      const results = await Promise.all(selectedIds.map((id) => toggleCapVisibilityAction(id, nextVisible)))
      const firstError = results.find((result) => result.error)

      setVisibilityConfirmOpen(false)
      router.refresh()

      if (firstError?.error) {
        setVisibilityError(firstError.error)
      }
    })
  }

  return (
    <div className="sticky top-0 z-10 bg-black text-white rounded-2xl px-6 py-4 mb-4 flex items-center justify-between flex-wrap gap-3">
      <span className="text-sm font-medium">
        {selectedIds.length} gorra{selectedIds.length === 1 ? '' : 's'} seleccionada
        {selectedIds.length === 1 ? '' : 's'}
      </span>

      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={onCancel}
          className="bg-black text-white border border-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-900 transition"
        >
          Cancelar
        </button>
        {visibilityAction && (
          <button
            type="button"
            onClick={() => setVisibilityConfirmOpen(true)}
            className="bg-white dark:bg-gray-900 text-black dark:text-gray-100 px-4 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            {visibilityAction === 'hide' ? 'Volverlas Invisibles' : 'Volverlas Visibles'}
          </button>
        )}
        <button
          type="button"
          onClick={() => router.push(editHref)}
          className="bg-white dark:bg-gray-900 text-black dark:text-gray-100 px-4 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition"
        >
          Editar seleccionadas
        </button>
        <button
          type="button"
          onClick={() => setConfirmOpen(true)}
          className="bg-white dark:bg-gray-900 text-black dark:text-gray-100 px-4 py-2 rounded-lg text-sm hover:bg-gray-100 dark:hover:bg-gray-800 transition"
        >
          Eliminar seleccionadas
        </button>
      </div>

      {error && (
        <div className="w-full">
          <FormAlert error={error} />
        </div>
      )}

      {visibilityError && (
        <div className="w-full">
          <FormAlert error={visibilityError} />
        </div>
      )}

      <ConfirmDialog
        open={confirmOpen}
        title={`Eliminar ${selectedIds.length} gorra${selectedIds.length === 1 ? '' : 's'}`}
        description="Se eliminarán también sus imágenes. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        pending={isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleDelete}
      />

      <ConfirmDialog
        open={visibilityConfirmOpen}
        title={
          visibilityAction === 'hide'
            ? '¿Volver invisibles las gorras seleccionadas?'
            : '¿Volver visibles las gorras seleccionadas?'
        }
        description={
          visibilityAction === 'hide'
            ? 'Las gorras no serán eliminadas. Simplemente dejarán de mostrarse en la tienda hasta que vuelvan a estar visibles.'
            : 'Las gorras volverán a mostrarse normalmente en toda la tienda.'
        }
        confirmLabel="Confirmar"
        pending={isVisibilityPending}
        onCancel={() => setVisibilityConfirmOpen(false)}
        onConfirm={handleBulkVisibility}
      />
    </div>
  )
}
