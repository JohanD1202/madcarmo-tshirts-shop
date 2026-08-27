'use client'

import { useState, useTransition } from 'react'
import Modal from './Modal'
import ConfirmDialog from './ConfirmDialog'
import { queueCustomerEmailAction } from '@/lib/actions/admin_customers_email_actions'
import {
  CUSTOMER_EMAIL_SEGMENT_KEYS,
  CUSTOMER_EMAIL_SEGMENT_LABELS,
  EMAILS_NOT_ENABLED_MESSAGE,
  type CustomerEmailSegmentKey,
} from '@/lib/constants/customer_email_segments'

type AdminCustomersActionsModalProps = {
  open: boolean
  onClose: () => void
}

// Modal de "Acciones" de Admin -> Clientes. Por ahora solo contiene
// "Enviar Correos" con los dos segmentos que Admin -> Clientes sabe
// determinar (carrito abandonado / compra sin cuenta). NO envía nada:
// queueCustomerEmailAction valida permisos + segmentos y responde
// { queued: false } sin efectos secundarios (ver esa acción).
export default function AdminCustomersActionsModal({ open, onClose }: AdminCustomersActionsModalProps) {
  const [selected, setSelected] = useState<Set<CustomerEmailSegmentKey>>(new Set())
  const [error, setError] = useState('')
  const [confirmOpen, setConfirmOpen] = useState(false)
  const [result, setResult] = useState<string>('')
  const [isPending, startTransition] = useTransition()

  function reset() {
    setSelected(new Set())
    setError('')
    setResult('')
    setConfirmOpen(false)
  }

  function handleClose() {
    if (isPending) return
    reset()
    onClose()
  }

  function toggle(key: CustomerEmailSegmentKey, checked: boolean) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (checked) next.add(key)
      else next.delete(key)
      return next
    })
    setError('')
    setResult('')
  }

  function handleSend() {
    if (selected.size === 0) {
      setError('Selecciona al menos un segmento.')
      return
    }
    setError('')
    setConfirmOpen(true)
  }

  function handleConfirm() {
    startTransition(async () => {
      const res = await queueCustomerEmailAction({ segments: [...selected] })
      setConfirmOpen(false)
      if (!res.success) {
        setError(res.error)
        return
      }
      setResult(res.message)
    })
  }

  const selectedLabels = [...selected].map((key) => CUSTOMER_EMAIL_SEGMENT_LABELS[key])

  return (
    <>
      <Modal open={open} title="Acciones" onClose={handleClose}>
        <div className="space-y-4">
          <section>
            <h3 className="text-sm font-semibold mb-1">Enviar Correos</h3>
            <p className="text-xs text-gray-500 dark:text-gray-400 mb-3">
              Selecciona los segmentos a procesar (mínimo 1).
            </p>

            <div className="flex flex-col gap-2">
              {CUSTOMER_EMAIL_SEGMENT_KEYS.map((key) => (
                <label key={key} className="flex items-start gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="rounded mt-0.5"
                    checked={selected.has(key)}
                    onChange={(e) => toggle(key, e.target.checked)}
                    disabled={isPending}
                  />
                  <span>{CUSTOMER_EMAIL_SEGMENT_LABELS[key]}</span>
                </label>
              ))}
            </div>

            {error && <p role="alert" className="text-sm text-red-600 dark:text-red-400 mt-3">{error}</p>}
            {result && (
              <p className="text-sm text-amber-700 dark:text-amber-300 mt-3 rounded-lg bg-amber-50 dark:bg-amber-950/30 px-3 py-2">
                {result}
              </p>
            )}
          </section>
        </div>

        <div className="flex items-center justify-end gap-3 mt-6">
          <button
            type="button"
            onClick={handleClose}
            disabled={isPending}
            className="px-4 py-2 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-50"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSend}
            disabled={isPending}
            className="px-4 py-2 rounded-lg text-sm bg-black text-white hover:bg-gray-800 transition disabled:opacity-50"
          >
            Enviar Correos
          </button>
        </div>
      </Modal>

      <ConfirmDialog
        open={confirmOpen}
        title="¿Confirmas esta acción?"
        description={
          <div className="space-y-2">
            <p>Se ha seleccionado:</p>
            <ul className="list-disc pl-5 space-y-1">
              {selectedLabels.map((label) => (
                <li key={label}>{label}</li>
              ))}
            </ul>
            <p className="rounded-lg bg-amber-50 text-amber-800 dark:bg-amber-950/30 dark:text-amber-300 px-3 py-2">
              {EMAILS_NOT_ENABLED_MESSAGE} No se enviará ningún mensaje.
            </p>
          </div>
        }
        confirmLabel="Confirmar"
        cancelLabel="Cancelar"
        pending={isPending}
        onCancel={() => setConfirmOpen(false)}
        onConfirm={handleConfirm}
      />
    </>
  )
}
