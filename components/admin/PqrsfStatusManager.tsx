'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { updatePqrsfStatusAction } from '@/lib/actions/pqrsf_actions'
import { useToast } from '@/contexts/ToastContext'
import { PQRSF_STATUS_OPTIONS } from '@/lib/pqrsf/pqrsf_constants'
import type { PqrsfStatus } from '@/types/database'
import { PqrsfStatusBadge } from './PqrsfStatusBadge'

type PqrsfStatusManagerProps = {
  pqrsfId: string
  status: PqrsfStatus
}

// Badge + <select> en un mismo componente (mismo enfoque que
// OrderStatusManager): ambos comparten `value` y se actualizan juntos en
// cuanto el servidor responde. El admin puede mover la PQRSF a cualquiera
// de los 5 estados válidos — la validez la garantiza el CHECK de
// pqrsf_status_check y requireAdmin() en la Server Action; qué transición
// tiene sentido es criterio del equipo, no una máquina rígida (mismo
// criterio que los pedidos).
export default function PqrsfStatusManager({ pqrsfId, status }: PqrsfStatusManagerProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [value, setValue] = useState<PqrsfStatus>(status)
  const [isPending, startTransition] = useTransition()

  function handleChange(next: PqrsfStatus) {
    if (next === value || isPending) return
    const previous = value
    setValue(next)

    startTransition(async () => {
      const result = await updatePqrsfStatusAction(pqrsfId, next)
      if (result.error) {
        setValue(previous) // revierte el select si el servidor rechazó
        showToast(result.error, 'error')
        return
      }
      showToast('Estado de la PQRSF actualizado')
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <PqrsfStatusBadge status={value} />
      <select
        value={value}
        disabled={isPending}
        onChange={(e) => handleChange(e.target.value as PqrsfStatus)}
        aria-label="Estado de la PQRSF"
        className="rounded-lg border px-3 py-2 text-sm bg-white disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
      >
        {PQRSF_STATUS_OPTIONS.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
      {isPending && (
        <Loader2 size={16} className="animate-spin text-gray-400 dark:text-gray-500" aria-label="Actualizando…" />
      )}
    </div>
  )
}
