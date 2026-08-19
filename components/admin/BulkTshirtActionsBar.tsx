'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { deleteTshirtAction, toggleTshirtVisibilityAction } from '@/lib/actions/admin_tshirts_actions'
import { resolveBulkVisibilityAction } from '@/lib/utils/tshirt_visibility'
import ConfirmDialog from './ConfirmDialog'
import FormAlert from './FormAlert'

type SelectableTshirt = { id: string; is_visible: boolean }

type BulkTshirtActionsBarProps = {
  selectedTshirts: SelectableTshirt[]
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
//
// "Volverlas Invisibles/Visibles" sigue el mismo patrón: reutiliza
// toggleTshirtVisibilityAction (la misma acción del toggle individual "Visible/
// Invisible" en la columna Estado, ver TshirtVisibilityToggle) una vez por
// camiseta seleccionada — un solo estado (is_visible), sin lógica de negocio
// nueva. A diferencia de eliminar, no limpia la selección al terminar (la
// camiseta sigue existiendo, ver requisito "mantener selección coherente");
// TshirtList ya no resetea la selección en este caso porque el conjunto de
// ids visibles no cambia (ver idsKey ahí).
export default function BulkTshirtActionsBar({ selectedTshirts, editHref, onCancel, onDeleted }: BulkTshirtActionsBarProps) {
  const router = useRouter()
  const selectedIds = selectedTshirts.map((tshirt) => tshirt.id)

  const [confirmOpen, setConfirmOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  const [visibilityConfirmOpen, setVisibilityConfirmOpen] = useState(false)
  const [visibilityError, setVisibilityError] = useState('')
  const [isVisibilityPending, startVisibilityTransition] = useTransition()

  // Recalculado en cada render a partir de la selección actual: aparece y
  // desaparece a medida que el usuario marca/desmarca camisetas, sin estado
  // propio que pueda desincronizarse (ver requisito "dinámico").
  const visibilityAction = resolveBulkVisibilityAction(selectedTshirts)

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

  function handleBulkVisibility() {
    if (!visibilityAction) return
    const nextVisible = visibilityAction === 'show'

    setVisibilityError('')
    startVisibilityTransition(async () => {
      const results = await Promise.all(selectedIds.map((id) => toggleTshirtVisibilityAction(id, nextVisible)))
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
        {selectedIds.length} camiseta{selectedIds.length === 1 ? '' : 's'} seleccionada
        {selectedIds.length === 1 ? '' : 's'}
      </span>

      <div className="flex items-center gap-3">
        {/* Orden: Cancelar, (Volverlas Invisibles/Visibles), Editar,
            Eliminar. "Cancelar": fondo negro + texto blanco pedidos
            explícitamente, con borde blanco para que siga siendo
            distinguible sobre la barra (que también es negra) — misma
            altura (px-4 py-2) que los demás botones. */}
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
        title={`Eliminar ${selectedIds.length} camiseta${selectedIds.length === 1 ? '' : 's'}`}
        description="Se eliminarán también sus imágenes y variantes. Esta acción no se puede deshacer."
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
            ? '¿Volver invisibles las camisetas seleccionadas?'
            : '¿Volver visibles las camisetas seleccionadas?'
        }
        description={
          visibilityAction === 'hide'
            ? 'Las camisetas no serán eliminadas. Simplemente dejarán de mostrarse en la tienda hasta que vuelvan a estar visibles.'
            : 'Las camisetas volverán a mostrarse normalmente en toda la tienda.'
        }
        confirmLabel="Confirmar"
        pending={isVisibilityPending}
        onCancel={() => setVisibilityConfirmOpen(false)}
        onConfirm={handleBulkVisibility}
      />
    </div>
  )
}
