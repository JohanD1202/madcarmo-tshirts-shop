'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { deleteTshirtAction } from '@/lib/actions/admin_tshirts_actions'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type BulkTshirtActionsBarProps = {
  selectedIds: string[]
  editHref: string
  onCancel: () => void
  onDeleted: () => void
}

// Barra de selección múltiple del Dashboard de Camisetas (/admin/camisetas,
// ver TshirtList.tsx). "Editar seleccionadas" navega a la pantalla nueva de
// Edición Masiva (/admin/camisetas/edicion-masiva) — nunca a Carga Masiva.
// "Eliminar seleccionadas" reutiliza deleteTshirtAction tal cual (el mismo
// que ya usa DeleteProductButton en el CRUD individual), una vez por
// camiseta, con la misma confirmación (ConfirmDialog) antes de borrar — no
// hay lógica de borrado nueva, solo el loop que la aplica a la selección.
export default function BulkTshirtActionsBar({ selectedIds, editHref, onCancel, onDeleted }: BulkTshirtActionsBarProps) {
  const router = useRouter()
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  function handleDelete() {
    setError('')
    startTransition(async () => {
      const results = await Promise.all(selectedIds.map((id) => deleteTshirtAction(id)))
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

  return (
    <div className="sticky top-0 z-10 bg-black text-white rounded-2xl px-6 py-4 mb-4 flex items-center justify-between flex-wrap gap-3">
      <span className="text-sm font-medium">
        {selectedIds.length} camiseta{selectedIds.length === 1 ? '' : 's'} seleccionada
        {selectedIds.length === 1 ? '' : 's'}
      </span>

      <div className="flex items-center gap-3">
        {/* Orden: Cancelar, Editar, Eliminar. "Cancelar": fondo negro +
            texto blanco pedidos explícitamente, con borde blanco para que
            siga siendo distinguible sobre la barra (que también es
            negra) — misma altura (px-4 py-2) que los otros dos botones. */}
        <button
          type="button"
          onClick={onCancel}
          className="bg-black text-white border border-white px-4 py-2 rounded-lg text-sm font-medium hover:bg-gray-900 transition"
        >
          Cancelar
        </button>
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

      <ConfirmDialog
        open={confirmOpen}
        title={`Eliminar ${selectedIds.length} camiseta${selectedIds.length === 1 ? '' : 's'}`}
        description="Se eliminarán también sus imágenes y variantes. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        pending={isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleDelete}
      />
    </div>
  )
}
