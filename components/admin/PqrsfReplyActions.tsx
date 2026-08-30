'use client'

import { Copy, Mail } from 'lucide-react'
import { useToast } from '@/contexts/ToastContext'
import { copyToClipboard } from '@/lib/utils/clipboard'

type PqrsfReplyActionsProps = {
  email: string
  radicado: string
  subject: string
}

// "Responder solicitud" del detalle de una PQRSF (FASE 14). Misma lógica y
// experiencia que "Escribir correo" del perfil de cliente
// (AdminCustomerQuickActions): un enlace `mailto:` que abre el cliente de
// correo del administrador con el destinatario ya puesto (el correo asociado
// a la PQRSF), más un botón para copiar ese correo. No hay un compositor de
// correo enriquecido en el proyecto — `mailto:` es la única implementación de
// "escribir correo" que existe, y se reutiliza tal cual.
//
// Arquitectura preparada para el futuro (FASE 14 / FASE 19): cuando exista una
// tabla de historial de respuestas, este componente será el punto donde la
// respuesta enviada quede asociada a la PQRSF. Hoy NO se crea ese sistema.
export default function PqrsfReplyActions({ email, radicado, subject }: PqrsfReplyActionsProps) {
  const { showToast } = useToast()

  async function copyEmail() {
    const ok = await copyToClipboard(email)
    showToast(ok ? 'Correo copiado' : 'No se pudo copiar el correo', ok ? 'success' : 'error')
  }

  const mailtoHref = `mailto:${email}?subject=${encodeURIComponent(`[${radicado}] ${subject}`)}`

  const btn =
    'inline-flex items-center gap-2 px-3 py-1.5 rounded-lg text-sm border dark:border-gray-700 hover:bg-gray-50 dark:hover:bg-gray-800 transition'

  return (
    <div className="flex flex-wrap gap-2">
      <a href={mailtoHref} className={btn}>
        <Mail size={14} />
        Responder solicitud
      </a>
      <button type="button" className={btn} onClick={copyEmail}>
        <Copy size={14} />
        Copiar correo
      </button>
    </div>
  )
}
