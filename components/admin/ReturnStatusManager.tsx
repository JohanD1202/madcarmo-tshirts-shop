'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { updateReturnStatusAction, saveReturnNotesAction } from '@/lib/actions/return_actions'
import { useToast } from '@/contexts/ToastContext'
import { RETURN_STATUS_LABELS, RETURN_STATUS_TRANSITIONS } from '@/lib/returns/return_constants'
import type { ReturnStatus } from '@/types/database'
import { ReturnStatusBadge } from '@/components/returns/ReturnStatusBadge'

type Props = {
  returnId: string
  number: string
  status: ReturnStatus
  adminNotes: string
}

const inputClass =
  'w-full rounded-lg border px-3 py-2 text-sm bg-white dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-black'

// Badge + selector de la SIGUIENTE transición válida (RETURN_STATUS_TRANSITIONS
// — misma máquina que valida el servidor y el trigger
// returns_prevent_status_regression) + campos condicionales según el destino
// + editor de observaciones. Mismo espíritu que PqrsfStatusManager /
// OrderStatusManager.
export default function ReturnStatusManager({ returnId, number, status, adminNotes }: Props) {
  const router = useRouter()
  const { showToast } = useToast()
  const [current, setCurrent] = useState<ReturnStatus>(status)
  const [target, setTarget] = useState<ReturnStatus | ''>('')
  const [note, setNote] = useState('')
  const [tracking, setTracking] = useState('')
  const [carrier, setCarrier] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [refundMethod, setRefundMethod] = useState('')
  const [refundReference, setRefundReference] = useState('')
  const [inspectionNotes, setInspectionNotes] = useState('')
  const [notes, setNotes] = useState(adminNotes)
  const [isPending, startTransition] = useTransition()
  const [isSavingNotes, startNotesTransition] = useTransition()

  const nextOptions = RETURN_STATUS_TRANSITIONS[current]
  const needsTracking = target === 'en_transito'
  const needsRefund = target === 'reembolsada'
  const needsInspection = target === 'aceptada' || target === 'no_aceptada'

  function applyChange() {
    if (!target || isPending) return
    startTransition(async () => {
      const result = await updateReturnStatusAction(returnId, target, {
        note: note.trim() || undefined,
        trackingNumber: needsTracking ? tracking.trim() : undefined,
        carrierInfo: needsTracking ? carrier.trim() : undefined,
        refundAmount: needsRefund ? Number(refundAmount) : undefined,
        refundMethod: needsRefund ? refundMethod.trim() : undefined,
        refundReference: needsRefund ? refundReference.trim() : undefined,
        inspectionNotes: needsInspection ? inspectionNotes.trim() : undefined,
      })
      if (result.error) {
        showToast(result.error, 'error')
        return
      }
      setCurrent(target)
      setTarget('')
      setNote('')
      showToast('Devolución actualizada')
      router.refresh()
    })
  }

  function saveNotes() {
    if (isSavingNotes) return
    startNotesTransition(async () => {
      const result = await saveReturnNotesAction(returnId, notes)
      if (result.error) {
        showToast(result.error, 'error')
        return
      }
      showToast('Observaciones guardadas')
      router.refresh()
    })
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center gap-3">
        <span className="text-sm text-gray-500 dark:text-gray-400">Estado actual:</span>
        <ReturnStatusBadge status={current} />
      </div>

      {nextOptions.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border dark:border-gray-800 p-4">
          <label className="text-sm font-medium">Avanzar la devolución</label>
          <select
            value={target}
            disabled={isPending}
            onChange={(e) => setTarget(e.target.value as ReturnStatus | '')}
            className={inputClass}
            aria-label="Nuevo estado de la devolución"
          >
            <option value="">Selecciona el siguiente estado…</option>
            {nextOptions.map((option) => (
              <option key={option} value={option}>
                {RETURN_STATUS_LABELS[option]}
              </option>
            ))}
          </select>

          {needsTracking && (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                value={tracking}
                onChange={(e) => setTracking(e.target.value)}
                placeholder="Número de guía *"
                className={inputClass}
              />
              <input
                value={carrier}
                onChange={(e) => setCarrier(e.target.value)}
                placeholder="Transportadora *"
                className={inputClass}
              />
            </div>
          )}

          {needsInspection && (
            <textarea
              value={inspectionNotes}
              onChange={(e) => setInspectionNotes(e.target.value)}
              placeholder="Resultado / observaciones de la inspección"
              rows={2}
              className={inputClass}
            />
          )}

          {needsRefund && (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <input
                value={refundAmount}
                onChange={(e) => setRefundAmount(e.target.value)}
                type="number"
                min="0"
                placeholder="Valor reembolsado *"
                className={inputClass}
              />
              <input
                value={refundMethod}
                onChange={(e) => setRefundMethod(e.target.value)}
                placeholder="Medio de reembolso *"
                className={inputClass}
              />
              <input
                value={refundReference}
                onChange={(e) => setRefundReference(e.target.value)}
                placeholder="Referencia (opcional)"
                className={inputClass}
              />
            </div>
          )}

          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Nota para el historial (opcional)"
            rows={2}
            className={inputClass}
          />

          <button
            type="button"
            onClick={applyChange}
            disabled={!target || isPending}
            className="self-start inline-flex items-center gap-2 rounded-full bg-black px-5 py-2 text-sm font-medium text-white transition hover:bg-gray-800 disabled:opacity-40 dark:bg-white dark:text-black"
          >
            {isPending && <Loader2 size={14} className="animate-spin" />}
            Aplicar cambio
          </button>
        </div>
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Esta devolución está en un estado final ({RETURN_STATUS_LABELS[current]}); no admite más
          cambios.
        </p>
      )}

      <div className="flex flex-col gap-2 rounded-xl border dark:border-gray-800 p-4">
        <label className="text-sm font-medium">Observaciones</label>
        <textarea
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="Notas internas sobre la devolución"
          className={inputClass}
        />
        <button
          type="button"
          onClick={saveNotes}
          disabled={isSavingNotes}
          className="self-start inline-flex items-center gap-2 rounded-full border px-5 py-2 text-sm font-medium transition hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:hover:bg-gray-800"
        >
          {isSavingNotes && <Loader2 size={14} className="animate-spin" />}
          Guardar observaciones
        </button>
        <p className="text-xs text-gray-400 dark:text-gray-500">
          Cada avance de estado con nota queda además en el historial de abajo. El aviso al número de
          guía ({number}) se comparte con el cliente por los canales de atención.
        </p>
      </div>
    </div>
  )
}
