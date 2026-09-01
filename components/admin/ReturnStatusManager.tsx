'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Loader2 } from 'lucide-react'
import { updateReturnStatusAction, saveReturnNotesAction } from '@/lib/actions/return_actions'
import { useToast } from '@/contexts/ToastContext'
import {
  RETURN_STATUS_LABELS,
  RETURN_STATUS_TRANSITIONS,
  returnStatusSendsCustomerEmail,
} from '@/lib/returns/return_constants'
import { validateReturnStatusChangeFields } from '@/lib/returns/return_status_rules'
import type { ReturnStatus } from '@/types/database'
import { ReturnStatusBadge } from '@/components/returns/ReturnStatusBadge'
import ConfirmDialog from './ConfirmDialog'

type Props = {
  returnId: string
  number: string
  status: ReturnStatus
  adminNotes: string
}

const inputClass =
  'w-full rounded-lg border px-3 py-2 text-sm bg-white dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-black'
// Igual que inputClass pero sin las flechitas de incremento/decremento del
// <input type="number"> (requisito 14) — mismo idiom que el resto de inputs
// numéricos del panel (BulkTshirtPriceModal, ComboForm, etc.). Se mantiene
// el teclado numérico y las validaciones nativas.
const numberInputClass = `${inputClass} [appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none`

function ConfirmRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="mt-2 first:mt-0">
      <p className="text-xs text-gray-400 dark:text-gray-500">{label}</p>
      <p className="text-sm text-black dark:text-gray-100">{value}</p>
    </div>
  )
}

// Badge + selector de la SIGUIENTE transición válida (RETURN_STATUS_TRANSITIONS
// — misma máquina que valida el servidor y el trigger
// returns_prevent_status_regression) + diálogo de confirmación (mismo patrón
// que OrderStatusManager): antes de ejecutar el cambio se muestra estado
// actual → nuevo estado, los campos que ese estado exige (guía/transportadora
// para "En tránsito", valor para "Reembolsada") y la nota, con el aviso de
// que la nota va al historial y —cuando corresponde— al correo del cliente.
// Nada se envía al servidor hasta que el admin confirma.
export default function ReturnStatusManager({ returnId, number, status, adminNotes }: Props) {
  const router = useRouter()
  const { showToast } = useToast()
  const [current, setCurrent] = useState<ReturnStatus>(status)
  // Destino todavía NO confirmado: mientras no sea null el ConfirmDialog está
  // abierto y nada se ha enviado.
  const [pendingTarget, setPendingTarget] = useState<ReturnStatus | null>(null)
  const [note, setNote] = useState('')
  const [tracking, setTracking] = useState('')
  const [carrier, setCarrier] = useState('')
  const [refundAmount, setRefundAmount] = useState('')
  const [refundMethod, setRefundMethod] = useState('')
  const [refundReference, setRefundReference] = useState('')
  const [notes, setNotes] = useState(adminNotes)
  const [isPending, startTransition] = useTransition()
  const [isSavingNotes, startNotesTransition] = useTransition()

  const nextOptions = RETURN_STATUS_TRANSITIONS[current] ?? []
  const needsTracking = pendingTarget === 'en_transito'
  const needsRefund = pendingTarget === 'aceptada_y_reembolsada'
  const noteRequired =
    pendingTarget === 'aceptada_y_reembolsada' ||
    pendingTarget === 'rechazada' ||
    pendingTarget === 'no_aceptada'
  const willEmailCustomer = pendingTarget != null && returnStatusSendsCustomerEmail(pendingTarget)

  const parsedRefund = refundAmount.trim() === '' ? Number.NaN : Number(refundAmount)

  function requestChange(next: ReturnStatus | '') {
    if (!next || next === current || isPending) return
    setNote('')
    setTracking('')
    setCarrier('')
    setRefundAmount('')
    setRefundMethod('')
    setRefundReference('')
    setPendingTarget(next)
  }

  function cancelChange() {
    setPendingTarget(null)
  }

  function confirmChange() {
    if (!pendingTarget || isPending) return
    const target = pendingTarget

    // Validación centralizada: EXACTAMENTE la misma que corre el servidor
    // (updateReturnStatus) y refuerza el trigger.
    const fieldsError = validateReturnStatusChangeFields(target, {
      trackingNumber: needsTracking ? tracking.trim() : undefined,
      carrierInfo: needsTracking ? carrier.trim() : undefined,
      refundAmount: needsRefund ? parsedRefund : undefined,
      refundMethod: needsRefund ? refundMethod.trim() : undefined,
      note: note.trim() || undefined,
    })
    if (fieldsError) {
      showToast(fieldsError, 'error')
      return
    }

    setPendingTarget(null)

    startTransition(async () => {
      const result = await updateReturnStatusAction(returnId, target, {
        note: note.trim() || undefined,
        trackingNumber: needsTracking ? tracking.trim() : undefined,
        carrierInfo: needsTracking ? carrier.trim() : undefined,
        refundAmount: needsRefund ? parsedRefund : undefined,
        refundMethod: needsRefund ? refundMethod.trim() || undefined : undefined,
        refundReference: needsRefund ? refundReference.trim() || undefined : undefined,
      })

      if (result.error) {
        showToast(result.error, 'error')
        return
      }

      setCurrent(target)
      setNote('')
      if (result.emailWarning) {
        showToast(result.emailWarning, 'error')
      } else if (returnStatusSendsCustomerEmail(target)) {
        showToast('Devolución actualizada y correo enviado al cliente')
      } else {
        showToast('Devolución actualizada')
      }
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
        {isPending && (
          <Loader2 size={16} className="animate-spin text-gray-400 dark:text-gray-500" aria-label="Actualizando…" />
        )}
      </div>

      {nextOptions.length > 0 ? (
        <div className="flex flex-col gap-3 rounded-xl border dark:border-gray-800 p-4">
          <label className="text-sm font-medium" htmlFor="return-next-status">
            Avanzar la devolución
          </label>
          <select
            id="return-next-status"
            value=""
            disabled={isPending}
            onChange={(e) => requestChange(e.target.value as ReturnStatus | '')}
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
          <p className="text-xs text-gray-500 dark:text-gray-400">
            Al elegir un estado se te pedirá confirmar el cambio antes de aplicarlo.
          </p>
        </div>
      ) : (
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Esta devolución está en un estado final ({RETURN_STATUS_LABELS[current]}); no admite más
          cambios.
        </p>
      )}

      <div className="flex flex-col gap-2 rounded-xl border dark:border-gray-800 p-4">
        <label className="text-sm font-medium" htmlFor="return-admin-notes">
          Observaciones internas
        </label>
        <textarea
          id="return-admin-notes"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          rows={4}
          placeholder="Notas internas sobre la devolución (no se envían al cliente)"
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
        <p className="text-xs text-gray-600 dark:text-gray-400">
          Las notas de cada avance de estado quedan en el historial de abajo. Este bloque es solo
          para observaciones internas de la devolución {number}.
        </p>
      </div>

      <ConfirmDialog
        open={pendingTarget !== null}
        title="¿Confirmas cambiar el estado de la devolución?"
        confirmLabel="Confirmar cambio"
        cancelLabel="Cancelar"
        onCancel={cancelChange}
        onConfirm={confirmChange}
        description={
          pendingTarget && (
            <>
              <ConfirmRow label="Devolución" value={number} />
              <ConfirmRow label="Estado actual" value={RETURN_STATUS_LABELS[current]} />
              <ConfirmRow label="Nuevo estado" value={RETURN_STATUS_LABELS[pendingTarget]} />

              {needsTracking && (
                <div className="mt-3 grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="return-tracking">
                      Número de guía
                    </label>
                    <input
                      id="return-tracking"
                      value={tracking}
                      onChange={(e) => setTracking(e.target.value)}
                      placeholder="123456789"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="return-carrier">
                      Transportadora
                    </label>
                    <input
                      id="return-carrier"
                      value={carrier}
                      onChange={(e) => setCarrier(e.target.value)}
                      placeholder="Servientrega, Interrapidísimo…"
                      className={inputClass}
                    />
                  </div>
                  <p className="text-xs text-gray-500 dark:text-gray-400">
                    Ambos datos se incluyen en el correo al cliente.
                  </p>
                </div>
              )}

              {needsRefund && (
                <div className="mt-3 grid grid-cols-1 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="return-refund-amount">
                      Valor reembolsado
                    </label>
                    <input
                      id="return-refund-amount"
                      value={refundAmount}
                      onChange={(e) => setRefundAmount(e.target.value)}
                      type="number"
                      min="0"
                      inputMode="decimal"
                      placeholder="0"
                      className={numberInputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="return-refund-method">
                      Medio de reembolso <span className="text-red-600 dark:text-red-400">*</span>
                    </label>
                    <input
                      id="return-refund-method"
                      value={refundMethod}
                      onChange={(e) => setRefundMethod(e.target.value)}
                      placeholder="Transferencia, misma tarjeta…"
                      className={inputClass}
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="return-refund-ref">
                      Referencia (opcional)
                    </label>
                    <input
                      id="return-refund-ref"
                      value={refundReference}
                      onChange={(e) => setRefundReference(e.target.value)}
                      className={inputClass}
                    />
                  </div>
                </div>
              )}

              <div className="mt-3">
                <label className="block text-xs font-medium text-gray-500 dark:text-gray-400 mb-1" htmlFor="return-note">
                  Nota{noteRequired ? '' : ' (opcional)'}
                </label>
                <textarea
                  id="return-note"
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  rows={3}
                  placeholder={
                    pendingTarget === 'rechazada' || pendingTarget === 'no_aceptada'
                      ? 'Explica el motivo del rechazo (se envía al cliente y queda en el historial)'
                      : pendingTarget === 'aceptada_y_reembolsada'
                        ? 'Resultado de la inspección y detalle del reembolso'
                        : 'Información para el cliente sobre este cambio'
                  }
                  className={inputClass}
                />
                <p className="mt-1 text-xs text-gray-500 dark:text-gray-400">
                  {willEmailCustomer
                    ? 'Estas notas se guardarán en el historial de la devolución y serán incluidas en el correo enviado al cliente.'
                    : 'Estas notas se guardarán en el historial de la devolución. Este cambio de estado no envía ningún correo.'}
                </p>
              </div>
            </>
          )
        }
      />
    </div>
  )
}
