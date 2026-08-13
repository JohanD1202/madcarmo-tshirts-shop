'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { CheckCircle2, XCircle, Loader2 } from 'lucide-react'
import { unsubscribeNewsletterByTokenAction } from '@/lib/actions/newsletter_actions'
import type { UnsubscribeResult } from '@/lib/services/newsletter_confirmation_service'

type Status = UnsubscribeResult | 'loading'

const CONTENT: Record<Exclude<Status, 'loading'>, { icon: typeof CheckCircle2; iconClass: string; title: string; message: string }> = {
  unsubscribed: {
    icon: CheckCircle2,
    iconClass: 'text-gray-700 dark:text-gray-300',
    title: 'Te has desuscrito correctamente',
    message: 'Ya no recibirás nuestros correos promocionales de Madcarmo.',
  },
  already_unsubscribed: {
    icon: CheckCircle2,
    iconClass: 'text-gray-700 dark:text-gray-300',
    title: 'Tu suscripción ya estaba cancelada',
    message: 'Este correo ya no recibe el Newsletter de Madcarmo. No necesitas hacer nada más.',
  },
  expired: {
    icon: XCircle,
    iconClass: 'text-gray-400 dark:text-gray-500',
    title: 'Enlace no válido',
    message: 'No pudimos procesar tu solicitud de desuscripción. El enlace no es válido.',
  },
  invalid: {
    icon: XCircle,
    iconClass: 'text-gray-400 dark:text-gray-500',
    title: 'Enlace no válido',
    message: 'No pudimos procesar tu solicitud de desuscripción. El enlace no es válido.',
  },
}

// Página a la que llega el usuario al hacer clic en "Desuscribirme" al pie
// de un correo del Newsletter (ver lib/email/templates/layout.ts,
// renderUnsubscribeFooter). Mismo patrón que NewsletterConfirmClient: la
// desuscripción es una mutación (marca el token como usado, actualiza
// newsletter_subscribers) — corre en una Server Action
// (unsubscribeNewsletterByTokenAction, que sí puede llamar revalidatePath)
// disparada al montar, no directamente en el Server Component de la página.
export default function NewsletterUnsubscribeClient({ token }: { token: string | null }) {
  const [status, setStatus] = useState<Status>(token ? 'loading' : 'invalid')
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    if (!token) return

    startTransition(async () => {
      const result = await unsubscribeNewsletterByTokenAction(token)
      setStatus(result.status)
    })
    // Solo debe correr una vez al montar, con el token de la URL en ese momento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (status === 'loading' || isPending) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <Loader2 size={40} className="animate-spin text-gray-400" />
        <p className="text-gray-500 dark:text-gray-400">Procesando tu solicitud...</p>
      </div>
    )
  }

  const { icon: Icon, iconClass, title, message } = CONTENT[status]

  return (
    <div className="flex flex-col items-center gap-4 text-center">
      <Icon size={48} className={iconClass} />
      <h1 className="text-2xl font-semibold">{title}</h1>
      <p className="text-gray-500 dark:text-gray-400">{message}</p>
      <Link href="/" className="mt-4 px-8 py-3 rounded-full text-sm font-medium tracking-wide bg-black text-white hover:bg-gray-800 transition">
        Volver a Madcarmo
      </Link>
    </div>
  )
}
