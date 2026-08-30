'use client'

import { Copy, Mail } from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import { copyToClipboard } from '@/lib/utils/clipboard'

type PqrsfReplyActionsProps = {
  email: string
  phone: string
  radicado: string
  subject: string
}

// "Responder solicitud" del detalle de una PQRSF. Misma lógica y experiencia
// que "Escribir correo" del perfil de cliente (AdminCustomerQuickActions): un
// enlace `mailto:` que abre el cliente de correo del administrador con el
// destinatario ya puesto (el correo asociado a la PQRSF). Junto a él, un botón
// para copiar el TELÉFONO de la PQRSF al portapapeles (reutiliza el mismo
// helper copyToClipboard). El correo NO se elimina de la PQRSF ni de la DB —
// solo cambia qué copia este botón.
//
// Arquitectura preparada para el futuro: cuando exista una tabla de historial
// de respuestas, este componente será el punto donde la respuesta enviada
// quede asociada a la PQRSF. Hoy NO se crea ese sistema.
export default function PqrsfReplyActions({ email, phone, radicado, subject }: PqrsfReplyActionsProps) {
  const { showToast } = useToast()

  async function copyPhone() {
    const ok = await copyToClipboard(phone)
    showToast(ok ? 'Teléfono copiado' : 'No se pudo copiar el teléfono', ok ? 'success' : 'error')
  }

  const mailtoHref = `mailto:${email}?subject=${encodeURIComponent(`[${radicado}] ${subject}`)}`

  const btn =
    'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition disabled:opacity-40 disabled:cursor-not-allowed'

  return (
    <div className="flex flex-wrap gap-2">
      <a href={mailtoHref} className={btn}>
        <Mail size={14} />
        Responder solicitud
      </a>
      <button type="button" className={btn} onClick={copyPhone} disabled={!phone}>
        <Copy size={14} />
        Copiar teléfono
      </button>
    </div>
  )
}
