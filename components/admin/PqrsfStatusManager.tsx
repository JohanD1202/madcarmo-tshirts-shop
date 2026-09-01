'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { updatePqrsfStatusAction } from '@/lib/actions/pqrsf_actions'
import { useToast } from '@/contexts/ToastContext'
import { PQRSF_STATUS_LABELS, PQRSF_STATUS_TRANSITIONS } from '@/lib/pqrsf/pqrsf_constants'
import type { PqrsfStatus } from '@/types/database'
import { PqrsfStatusBadge } from './PqrsfStatusBadge'
import ConfirmDialog from './ConfirmDialog'

type PqrsfStatusManagerProps = {
  pqrsfId: string
  radicado: string
  status: PqrsfStatus
}

function ConfirmRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-2 first:mt-0">
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm text-black dark:text-gray-100">{value}</p>
    </div>
  )
}

// Badge + <select> + diálogo de confirmación en un mismo componente — mismo
// enfoque que OrderStatusManager: el badge y el select comparten una única
// fuente de verdad (`value`) y se actualizan juntos cuando el servidor
// responde.
//
// El <select> solo ofrece las transiciones ALCANZABLES hacia adelante desde
// el estado actual (PQRSF_STATUS_TRANSITIONS, la misma máquina que valida el
// servidor en updatePqrsfStatus y el trigger pqrsf_prevent_status_regression)
// — nunca un estado anterior ni un salto (FASE 3). Cuando ya no hay
// transiciones ('cerrada'), no se muestra el select. Antes de aplicar el
// cambio se pide confirmación por modal (FASE 4).
export default function PqrsfStatusManager({ pqrsfId, radicado, status }: PqrsfStatusManagerProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [value, setValue] = useState<PqrsfStatus>(status)
  // Selección todavía no confirmada — mientras no sea null el ConfirmDialog
  // está abierto y NADA se ha enviado al servidor.
  const [pendingStatus, setPendingStatus] = useState<PqrsfStatus | null>(null)
  const [isPending, startTransition] = useTransition()

  const availableTransitions = PQRSF_STATUS_TRANSITIONS[value]

  function requestChange(next: PqrsfStatus) {
    if (next === value || isPending) return
    setPendingStatus(next)
  }

  function cancelChange() {
    setPendingStatus(null)
  }

  function confirmChange() {
    if (!pendingStatus) return
    const next = pendingStatus
    setPendingStatus(null)

    startTransition(async () => {
      const result = await updatePqrsfStatusAction(pqrsfId, next)
      if (result.error) {
        showToast(result.error, 'error')
        return
      }
      setValue(next)
      showToast('Estado de la PQRSF actualizado')
      router.refresh()
    })
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      <PqrsfStatusBadge status={value} />

      {availableTransitions.length > 0 && (
        <select
          value={value}
          disabled={isPending}
          onChange={(e) => requestChange(e.target.value as PqrsfStatus)}
          aria-label="Estado de la PQRSF"
          className="rounded-lg border px-3 py-2 text-sm bg-white disabled:opacity-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
        >
          <option value={value}>{PQRSF_STATUS_LABELS[value]}</option>
          {availableTransitions.map((option) => (
            <option key={option} value={option}>
              {PQRSF_STATUS_LABELS[option]}
            </option>
          ))}
        </select>
      )}

      {isPending && (
        <Loader2 size={16} className="animate-spin text-gray-400 dark:text-gray-500" aria-label="Actualizando…" />
      )}

      <ConfirmDialog
        open={pendingStatus !== null}
        title="¿Cambiar estado de la PQRSF?"
        confirmLabel="Cambiar estado"
        cancelLabel="Cancelar"
        onCancel={cancelChange}
        onConfirm={confirmChange}
        description={
          pendingStatus && (
            <>
              <ConfirmRow label="PQRSF" value={radicado} />
              <ConfirmRow label="Estado actual" value={PQRSF_STATUS_LABELS[value]} />
              <ConfirmRow label="Nuevo estado" value={PQRSF_STATUS_LABELS[pendingStatus]} />
            </>
          )
        }
      />
    </div>
  )
}
