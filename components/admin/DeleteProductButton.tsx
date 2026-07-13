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
}

export default function DeleteProductButton({
  id,
  name,
  redirectTo,
  variant = 'icon',
}: DeleteProductButtonProps) {
  const router = useRouter()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState('')
  const [isPending, startTransition] = useTransition()

  function handleConfirm() {
    setError('')
    startTransition(async () => {
      const result = await deleteTshirtAction(id)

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
          className="flex items-center gap-1 text-gray-500 hover:text-red-600 transition"
        >
          <Trash2 size={14} />
          Eliminar
        </button>
      ) : (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="border border-red-200 text-red-600 px-4 py-2 rounded-lg text-sm hover:bg-red-50 transition"
        >
          Eliminar camiseta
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
      {error && <p className="text-xs text-red-600 mt-1">{error}</p>}
    </>
  )
}
