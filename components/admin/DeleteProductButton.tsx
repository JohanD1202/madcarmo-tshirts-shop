'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { deleteTshirtAction } from '@/lib/actions/admin_tshirts_actions'
import ConfirmDialog from './ConfirmDialog'

type DeleteProductButtonProps = {
  id: string
  name: string
  redirectTo?: string
  variant?: 'icon' | 'button'
  // 'camiseta' por defecto (comportamiento histórico, sin cambios para los
  // callsites existentes). Gorras pasa entityLabel="gorra" + deleteAction
  // (ver DeleteCapButton en components/admin/CapList.tsx) para reutilizar
  // este mismo componente sin duplicar la lógica de confirmación/pending.
  entityLabel?: string
  deleteAction?: (id: string) => Promise<{ error?: string }>
}

export default function DeleteProductButton({
  id,
  name,
  redirectTo,
  variant = 'icon',
  entityLabel = 'camiseta',
  deleteAction = deleteTshirtAction,
}: DeleteProductButtonProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  function handleConfirm() {
    setError('')
    startTransition(async () => {
      const result = await deleteAction(id)

      if (result.error) {
        setError(result.error)
        return
      }

      setOpen(false)
      if (redirectTo) router.push(redirectTo)
      else router.refresh()
    })
  }

  return (
    <>
      {variant === 'icon' ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label={`Eliminar ${name}`}
          className="flex items-center gap-1 text-sm text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition"
        >
          <Trash2 size={14} />
          Eliminar
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="border border-red-200 dark:border-red-900 text-red-600 dark:text-red-400 px-4 py-2 rounded-lg text-sm hover:bg-red-50 dark:hover:bg-red-950/40 transition"
        >
          Eliminar {entityLabel}
        </button>
      )}

      <ConfirmDialog
        open={open}
        title={`Eliminar "${name}"`}
        description="Se eliminarán también sus imágenes y variantes. Esta acción no se puede deshacer."
        confirmLabel="Eliminar"
        danger
        pending={isPending}
        onCancel={() => setOpen(false)}
        onConfirm={handleConfirm}
      />
      {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1">{error}</p>}
    </>
  )
}
