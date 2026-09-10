'use client'

import { useEffect, useState } from 'react'
import { MessageSquareText } from 'lucide-react'
import { useSurveyModal } from '@/contexts/SurveyModalContext'

// Acceso flotante a la encuesta NPS. ESPEJO del aviso lateral del Newsletter
// (components/newsletter/NewsletterPromoBar.tsx): mismo `fixed top-1/2
// -translate-y-1/2`, mismo z-40, misma animación de entrada (rAF -> entered),
// mismos radios/sombra/tipografía y modo oscuro — pero anclado al borde
// IZQUIERDO (`left-0`, `rounded-r-2xl`, salida hacia `-translate-x-[120%]`).
// Puramente presentacional: solo abre el modal global vía useSurveyModal().
// No toca el Newsletter ni su barra.
export default function SurveyPromoBar() {
  const { open } = useSurveyModal()
  const [entered, setEntered] = useState(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true))
    return () => cancelAnimationFrame(id)
  }, [])

  return (
    <div
      className={`fixed left-0 top-1/2 z-40 flex -translate-y-1/2 items-start transition-all duration-500 ease-out motion-reduce:transition-none motion-reduce:duration-0 ${
        entered ? 'translate-x-0 opacity-100' : '-translate-x-[120%] opacity-0'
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
    </div>
  )
}
