'use client'

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import NewsletterSubscribeForm from '@/components/newsletter/NewsletterSubscribeForm'
import { unsubscribeNewsletterAction } from '@/lib/actions/newsletter_actions'
import type { NewsletterSubscriptionStatus } from '@/types/database'

type NewsletterAccountSectionProps = {
  email: string
  initialStatus: NewsletterSubscriptionStatus | null
}

// Checkbox "Quiero recibir el boletín informativo con promociones" de Mi
// Cuenta -> Datos personales. Deliberadamente FUERA del <form> de
// PersonalDataSection.tsx (ver ese componente): tiene su propio input de
// correo + botón "SUSCRIBIRME" (NewsletterSubscribeForm), y un <form>
// anidado dentro de otro <form> no es válido HTML. Por el mismo motivo,
// esto nunca pasa por "Guardar cambios" — marcar/desmarcar actúa de
// inmediato contra la base de datos (ver handleUncheck), como pide la
// tarea ("no basta con ocultar visualmente el formulario").
//
// isConfirmed se deriva únicamente de initialStatus (resuelto server-side en
// cada carga de /mi-cuenta, ver app/mi-cuenta/page.tsx). La suscripción
// ahora es inmediata (ya no hay confirmación por correo/enlace) — al
// enviar el formulario, NewsletterSubscribeForm ya queda registrado como
// 'confirmed' y muestra su propio estado de éxito en esta misma pestaña,
// aunque isConfirmed/checked de este componente solo se actualizan en la
// próxima carga de la página (sin callback de "recién suscrito" acá).
export default function NewsletterAccountSection({ email, initialStatus }: NewsletterAccountSectionProps) {
  const router = useRouter()
  const isConfirmed = initialStatus === 'confirmed'
  const [checked, setChecked] = useState(initialStatus === 'confirmed')
  const [error, setError] = useState<string | undefined>()
  const [isPending, startTransition] = useTransition()

  function handleCheck() {
    setError(undefined)
    setChecked(true)
    // Si ya está confirmado no hay nada más que hacer — el formulario de
    // suscripción solo aparece cuando falta completar la verificación (ver
    // render de abajo: `checked && !isConfirmed`).
  }

  function handleUncheck() {
    setError(undefined)
    setChecked(false)

    startTransition(async () => {
      const result = await unsubscribeNewsletterAction()
      if (result.error) {
        // Revierte el checkbox: la base de datos no cambió, así que la UI
        // tampoco debe quedar mostrando algo distinto a lo que hay guardado.
        setError(result.error)
        setChecked(true)
        return
      }

      router.refresh()
    })
  }

  return (
    <div className="max-w-2xl pt-2 border-t border-gray-100 dark:border-gray-800">
      <label className="flex items-start gap-3 text-sm cursor-pointer pt-2">
        <input
          type="checkbox"
          checked={checked}
          disabled={isPending}
          onChange={(e) => (e.target.checked ? handleCheck() : handleUncheck())}
          className="mt-0.5 accent-black disabled:opacity-50"
        />
        <span>Quiero recibir el boletín informativo con promociones</span>
      </label>
      {error && <p className="text-xs text-red-600 dark:text-red-400 mt-1 ml-6">{error}</p>}

      {checked && !isConfirmed && (
        <div className="mt-4 ml-6">
          <NewsletterSubscribeForm variant="account" defaultEmail={email} />
        </div>
      )}
    </div>
  )
}
