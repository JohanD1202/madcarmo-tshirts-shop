'use client'

import { useEffect, useState, useTransition } from 'react'
import Link from 'next/link'
import { CheckCircle2, Clock, XCircle, Loader2 } from 'lucide-react'
import { confirmNewsletterSubscriptionTokenAction } from '@/lib/actions/newsletter_actions'
import type { ConfirmationResult } from '@/lib/services/newsletter_confirmation_service'

type Status = ConfirmationResult | 'loading'

const CONTENT: Record<Exclude<Status, 'loading'>, { icon: typeof CheckCircle2; iconClass: string; title: string; message: string }> = {
  confirmed: {
    icon: CheckCircle2,
    iconClass: 'text-green-600 dark:text-green-500',
    title: '¡Suscripción confirmada!',
    message: 'Ya estás suscrito al Newsletter de Madcarmo. Recibirás nuestras promociones y novedades.',
  },
  already_confirmed: {
    icon: CheckCircle2,
    iconClass: 'text-green-600 dark:text-green-500',
    title: 'Tu suscripción ya estaba confirmada',
    message: 'Este correo ya está suscrito al Newsletter de Madcarmo. No necesitas hacer nada más.',
  },
  expired: {
    icon: Clock,
    iconClass: 'text-gray-400 dark:text-gray-500',
    title: 'El enlace expiró',
    message: 'Este enlace de confirmación ya venció. Vuelve a suscribirte desde el inicio para recibir uno nuevo.',
  },
  invalid: {
    icon: XCircle,
    iconClass: 'text-red-500',
    title: 'Enlace no válido',
    message: 'Este enlace de confirmación no es válido. Si ya intentaste suscribirte, vuelve a intentarlo desde el inicio.',
  },
}

// Página a la que llega el usuario al hacer clic en "CONFIRMAR MI
// SUSCRIPCIÓN" del correo (ver lib/email/templates/newsletter_confirmation_email.ts).
// La confirmación es una mutación (marca el token como usado, actualiza
// newsletter_subscribers) — por eso corre dentro de una Server Action
// (confirmNewsletterSubscriptionTokenAction, que sí puede llamar
// revalidatePath) disparada desde acá al montar, en vez de resolverse
// directamente en el Server Component de la página.
export default function NewsletterConfirmClient({ token }: { token: string | null }) {
  const [status, setStatus] = useState<Status>(token ? 'loading' : 'invalid')
  const [isPending, startTransition] = useTransition()

  useEffect(() => {
    if (!token) return

    startTransition(async () => {
      const result = await confirmNewsletterSubscriptionTokenAction(token)
      setStatus(result.status)
    })
    // Solo debe correr una vez al montar, con el token de la URL en ese momento.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  if (status === 'loading' || isPending) {
    return (
      <div className="flex flex-col items-center gap-4 text-center">
        <Loader2 size={40} className="animate-spin text-gray-400" />
        <p className="text-gray-500 dark:text-gray-400">Confirmando tu suscripción...</p>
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
