'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Trash2 } from 'lucide-react'
import { deleteTagAction } from '@/lib/actions/admin_tags_actions'
import ConfirmDialog from './ConfirmDialog'

type DeleteTagButtonProps = {
  id: string
  name: string
  tshirtCount: number
  redirectTo?: string
}

export default function DeleteTagButton({ id, name, tshirtCount, redirectTo }: DeleteTagButtonProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  function handleConfirm() {
    setError('')
    startTransition(async () => {
      const result = await deleteTagAction(id)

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
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Eliminar ${name}`}
        className="flex items-center gap-1 text-gray-500 dark:text-gray-400 hover:text-red-600 dark:hover:text-red-400 transition"
      >
        <Trash2 size={14} />
        Eliminar
      </button>

      <ConfirmDialog
        open={open}
        title={`Eliminar "${name}"`}
        description={
          tshirtCount > 0
            ? `Esta etiqueta está asociada a ${tshirtCount} camiseta${tshirtCount === 1 ? '' : 's'}. Se quitará la etiqueta de esas camisetas (no se eliminarán). Esta acción no se puede deshacer.`
            : 'Esta acción no se puede deshacer.'
        }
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
