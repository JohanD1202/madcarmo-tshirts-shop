'use client'

import { useEffect, useState, useSyncExternalStore } from 'react'
import { MessageSquareText, X } from 'lucide-react'
import { useSurveyModal } from '@/contexts/SurveyModalContext'
import {
  subscribeSurveyPromoDismissed,
  getSurveyPromoDismissedSnapshot,
  getServerSurveyPromoDismissedSnapshot,
  dismissSurveyPromo,
} from '@/lib/surveys/survey_promo_dismissed_store'

// Igual patrón que NewsletterPromoBar.tsx: al cerrar, primero se reproduce la
// animación de salida y solo DESPUÉS se persiste el cierre — así la barra no
// desaparece de golpe.
const DISMISS_ANIMATION_MS = 400

// Acceso flotante a la encuesta NPS. ESPEJO del aviso lateral del Newsletter
// (components/newsletter/NewsletterPromoBar.tsx): mismo `fixed top-1/2
// -translate-y-1/2`, mismo z-40, misma animación de entrada/salida, mismos
// radios/sombra/tipografía, mismo botón X reutilizado tal cual, y modo
// oscuro — pero anclado al borde IZQUIERDO (`left-0`, `rounded-r-2xl`, salida
// hacia `-translate-x-[120%]`, X a `-ml-2` en vez de `-mr-2`).
//
// Persistencia: mismo patrón EXACTO que el Newsletter
// (lib/newsletter/newsletter_promo_dismissed_store.ts), pero con su propia
// clave de localStorage (lib/surveys/survey_promo_dismissed_store.ts) — cerrar
// esta barra no oculta la del Newsletter ni viceversa, y no afecta el modal en
// sí (que sigue pudiendo abrirse desde otras ubicaciones, ej. Centro de Ayuda).
// Al estar ya cerrada (localStorage), este componente ni siquiera monta la
// barra: no reaparece durante la sesión ni en visitas siguientes hasta que se
// borre esa clave.
export default function SurveyPromoBar() {
  const { open } = useSurveyModal()
  const dismissed = useSyncExternalStore(
    subscribeSurveyPromoDismissed,
    getSurveyPromoDismissedSnapshot,
    getServerSurveyPromoDismissedSnapshot
  )
  const [entered, setEntered] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    if (dismissed) return
    const id = requestAnimationFrame(() => setEntered(true))
    return () => cancelAnimationFrame(id)
  }, [dismissed])

  // Botón X: es un <button> HERMANO del botón que abre el modal (no anidado
  // dentro), así que un click ahí nunca dispara el onClick del otro botón por
  // burbujeo — `stopPropagation()` es una segunda capa, igual que en
  // NewsletterPromoBar.handleClose.
  function handleClose(event: React.MouseEvent) {
    event.stopPropagation()
    setLeaving(true)
    window.setTimeout(dismissSurveyPromo, DISMISS_ANIMATION_MS)
  }

  if (dismissed) return null

  const shown = entered && !leaving

  return (
    <div
      className={`fixed left-0 top-1/2 z-40 flex -translate-y-1/2 items-start transition-all duration-500 ease-out motion-reduce:transition-none motion-reduce:duration-0 ${
        shown ? 'translate-x-0 opacity-100' : '-translate-x-[120%] opacity-0'
      }`}
    >
      <button
        type="button"
        onClick={open}
        aria-label="Cuéntanos tu experiencia: abrir la encuesta de satisfacción"
        className="flex flex-col items-center gap-3 rounded-r-2xl bg-black px-3 py-6 text-white shadow-lg transition hover:bg-gray-800"
      >
        <MessageSquareText size={18} aria-hidden="true" />
        <span className="[writing-mode:vertical-rl] text-xs font-semibold tracking-[0.2em]">
          Cuéntanos tu experiencia
        </span>
      </button>

      <button
        type="button"
        aria-label="Ocultar el acceso a la encuesta de satisfacción"
        onClick={handleClose}
        className="relative z-10 -ml-2 mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-gray-500 shadow-md transition hover:text-black dark:bg-gray-800 dark:text-gray-300 dark:hover:text-white"
      >
        <X size={13} />
      </button>
    </div>
  )
}
