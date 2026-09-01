'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { Copy, Loader2, Mail } from 'lucide-react'
import { respondPqrsfAction } from '@/lib/actions/pqrsf_actions'
import { useToast } from '@/contexts/ToastContext'
import { copyToClipboard } from '@/lib/utils/clipboard'
import type { PqrsfStatus } from '@/types/database'
import ConfirmDialog from './ConfirmDialog'

type PqrsfReplyActionsProps = {
  pqrsfId: string
  email: string
  phone: string
  radicado: string
  subject: string
  status: PqrsfStatus
}

const RESPONSE_MIN_LENGTH = 10
const RESPONSE_MAX_LENGTH = 5000

// "Responder solicitud" del detalle de una PQRSF.
//
// El botón SOLO aparece cuando la PQRSF está "En revisión" (único estado
// desde el que se puede responder). Al confirmar, la respuesta se guarda,
// se envía el correo al cliente y la PQRSF pasa automáticamente a
// "Respondida" (RPC respond_pqrsf). No hay forma de llegar a "Respondida"
// moviendo el selector de estado a mano.
//
// Junto a él, un botón para copiar el teléfono (sin cambios respecto de
// antes). Se retiró el enlace mailto: — la respuesta ahora queda registrada
// y se envía desde el sistema.
export default function PqrsfReplyActions({
  pqrsfId,
  email,
  phone,
  radicado,
  subject,
  status,
}: PqrsfReplyActionsProps) {
  const router = useRouter()
  const { showToast } = useToast()
  const [open, setOpen] = useState(false)
  const [message, setMessage] = useState('')
  const [isPending, startTransition] = useTransition()

  const canRespond = status === 'en_revision'
  const trimmedLength = message.trim().length
  const tooShort = trimmedLength < RESPONSE_MIN_LENGTH
  const tooLong = trimmedLength > RESPONSE_MAX_LENGTH

  async function copyPhone() {
    const ok = await copyToClipboard(phone)
    showToast(ok ? 'Teléfono copiado' : 'No se pudo copiar el teléfono', ok ? 'success' : 'error')
  }

  function openDialog() {
    setMessage('')
    setOpen(true)
  }

  function confirmResponse() {
    if (isPending) return
    if (tooShort) {
      showToast('La respuesta es obligatoria. Redáctala con el detalle suficiente para el cliente.', 'error')
      return
    }
    if (tooLong) {
      showToast(`La respuesta es demasiado larga (máximo ${RESPONSE_MAX_LENGTH} caracteres).`, 'error')
      return
    }

    startTransition(async () => {
      const result = await respondPqrsfAction(pqrsfId, message.trim())
      if (result.error) {
        showToast(result.error, 'error')
        return
      }
      setOpen(false)
      setMessage('')
      showToast(
        result.emailWarning ?? 'Respuesta enviada al cliente. La PQRSF quedó como "Respondida".',
        result.emailWarning ? 'error' : 'success'
      )
      router.refresh()
    })
  }

  const btn =
    'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <div className="flex flex-wrap items-center gap-2">
      {canRespond ? (
        <button type="button" className={btn} onClick={openDialog} disabled={isPending}>
          {isPending ? <Loader2 size={14} className="animate-spin" /> : <Mail size={14} />}
          Responder solicitud
        </button>
      ) : (
        <p className="text-xs text-gray-500 dark:text-gray-400">
          {status === 'recibida'
            ? 'Pasa la PQRSF a "En revisión" para poder responder al cliente.'
            : 'Esta PQRSF ya fue respondida.'}
        </p>
      )}

      <button type="button" className={btn} onClick={copyPhone} disabled={!phone}>
        <Copy size={14} />
        Copiar teléfono
      </button>

      <ConfirmDialog
        open={open}
        title="Responder la PQRSF"
        confirmLabel="Enviar respuesta"
        cancelLabel="Cancelar"
        pending={isPending}
        onCancel={() => !isPending && setOpen(false)}
        onConfirm={confirmResponse}
        description={
          <div className="mt-1">
            <p className="text-xs text-gray-500 dark:text-gray-400">
              {radicado} · {subject}
            </p>
            <p className="mt-2 text-xs text-gray-500 dark:text-gray-400">
              Se enviará por correo a <span className="font-medium">{email}</span> y la PQRSF pasará a
              «Respondida». La respuesta queda registrada y no se puede editar después.
            </p>
            <label className="mt-3 block text-xs font-medium text-gray-500 dark:text-gray-400" htmlFor="pqrsf-response">
              Respuesta al cliente <span className="text-red-600 dark:text-red-400">*</span>
            </label>
            <textarea
              id="pqrsf-response"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              rows={6}
              autoFocus
              placeholder="Redacta la respuesta que verá el cliente…"
              className="mt-1 w-full rounded-lg border px-3 py-2 text-sm bg-white dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100 outline-none focus:ring-2 focus:ring-black"
            />
            <p
              className={`mt-1 text-xs ${
                tooLong ? 'text-red-600 dark:text-red-400' : 'text-gray-400 dark:text-gray-500'
              }`}
            >
              {trimmedLength}/{RESPONSE_MAX_LENGTH}
            </p>
          </div>
        }
      />
    </div>
  )
}
