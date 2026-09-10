'use client'

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import { useSurveyModal } from '@/contexts/SurveyModalContext'
import SurveyForm from './SurveyForm'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Modal de la encuesta "Cuéntanos tu experiencia". Mismo patrón de
// foco/Escape/scroll-lock/animación/dark-mode que NewsletterPromoModal y
// CartDrawer — NO se reutiliza ese componente porque el newsletter está
// acoplado a NewsletterSubscribeForm y a su posición centrada; aquí el panel
// va en el CENTRO-DERECHA y es vertical. Montado SIEMPRE (una sola vez, desde
// app/layout.tsx) para poder animar entrada y salida con `isOpen`.
export default function SurveyModal() {
  const { isOpen, close } = useSurveyModal()
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!isOpen) return
    const panel = panelRef.current
    if (!panel) return

    const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ;(focusable[0] ?? panel).focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        close()
        return
      }
      if (event.key !== 'Tab' || !panel) return

      const items = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      if (items.length === 0) return
      const first = items[0]
      const last = items[items.length - 1]

      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault()
        last.focus()
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault()
        first.focus()
      }
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => document.removeEventListener('keydown', handleKeyDown)
  }, [isOpen, close])

  useEffect(() => {
    if (!isOpen) return
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [isOpen])

  return (
    <div className={`fixed inset-0 z-50 ${isOpen ? '' : 'pointer-events-none'}`} aria-hidden={!isOpen}>
      <div
        onClick={close}
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 motion-reduce:transition-none ${
          isOpen ? 'opacity-100' : 'opacity-0'
        }`}
      />

      {/* Centro-derecha en desktop (items-center + justify-end); centrado y a
          ancho casi completo en móvil (justify-center). Nunca ocupa toda la
          pantalla: max-w-md + max-h-[92vh] con scroll interno. */}
      <div className="absolute inset-0 flex items-center justify-center p-4 sm:justify-end sm:p-6">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="survey-modal-title"
          aria-describedby="survey-modal-intro"
          tabIndex={-1}
          onClick={(event) => event.stopPropagation()}
          className={`relative flex max-h-[92vh] w-full max-w-md flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none transition-all duration-300 ease-out motion-reduce:transition-none dark:bg-gray-900 ${
            isOpen ? 'translate-x-0 scale-100 opacity-100' : 'translate-x-3 scale-95 opacity-0'
          }`}
        >
          <button
            type="button"
            aria-label="Cerrar"
            onClick={close}
            className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-gray-500 shadow transition hover:text-black dark:bg-gray-800/90 dark:text-gray-300 dark:hover:text-white"
          >
            <X size={16} />
          </button>

          <div className="overflow-y-auto p-6 sm:p-7">
            <h2
              id="survey-modal-title"
              className="pr-8 text-xl font-semibold text-black dark:text-white"
              style={{ fontFamily: 'Fredoka' }}
            >
              Cuéntanos tu experiencia
            </h2>
            <p id="survey-modal-intro" className="mt-1 text-sm text-gray-600 dark:text-gray-400">
              Tu opinión nos ayuda a mejorar Madcarmo. Son cuatro preguntas rápidas y te toma
              menos de un minuto.
            </p>

            <div className="mt-5">
              {/* `key` por estado de apertura: cada vez que se abre, el
                  formulario arranca limpio (sin arrastrar la pantalla de
                  "gracias" ni respuestas de un envío anterior). */}
              <SurveyForm key={isOpen ? 'open' : 'closed'} />
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}
