'use client'

import { useEffect, useState } from 'react'
import { X } from 'lucide-react'

// Igual patrón que CartDrawer.tsx (handleRemove/REMOVE_ANIMATION_MS): al
// cerrar, primero se reproduce la animación de salida y solo DESPUÉS se
// avisa al padre (onDismiss) para que persista el cierre — así la barra no
// desaparece de golpe.
const DISMISS_ANIMATION_MS = 400

type NewsletterPromoBarProps = {
  title: string
  discountPercentage: number
  onOpen: () => void
  onDismiss: () => void
}

// Barra vertical fija en el borde derecho (ver requisito "barra lateral
// fija de promoción"). Puramente presentacional — no sabe nada de
// localStorage ni de si debe existir: NewsletterPromo.tsx decide cuándo
// montarla/desmontarla. Anima su propia entrada al montar y su propia
// salida al cerrar (dos fases: "leaving" dispara la transición, el
// setTimeout recién después notifica al padre).
export default function NewsletterPromoBar({ title, discountPercentage, onOpen, onDismiss }: NewsletterPromoBarProps) {
  const [entered, setEntered] = useState(false)
  const [leaving, setLeaving] = useState(false)

  useEffect(() => {
    const id = requestAnimationFrame(() => setEntered(true))
    return () => cancelAnimationFrame(id)
  }, [])

  function handleClose(e: React.MouseEvent) {
    e.stopPropagation()
    setLeaving(true)
    window.setTimeout(onDismiss, DISMISS_ANIMATION_MS)
  }

  const shown = entered && !leaving

  return (
    <div
      className={`fixed right-0 top-1/2 z-40 flex -translate-y-1/2 items-start transition-all duration-500 ease-out motion-reduce:transition-none motion-reduce:duration-0 ${
        shown ? 'translate-x-0 opacity-100' : 'translate-x-[120%] opacity-0'
      }`}
    >
      <button
        type="button"
        aria-label="Cerrar promoción del Newsletter"
        onClick={handleClose}
        className="relative z-10 -mr-2 mt-1 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-white text-gray-500 shadow-md transition hover:text-black dark:bg-gray-800 dark:text-gray-300 dark:hover:text-white"
      >
        <X size={13} />
      </button>

      <button
        type="button"
        onClick={onOpen}
        aria-label={`${title} — ${discountPercentage}% de descuento suscribiéndote al Newsletter`}
        className="flex flex-col items-center gap-3 rounded-l-2xl bg-black px-3 py-6 text-white shadow-lg transition hover:bg-gray-800"
      >
        <span className="[writing-mode:vertical-rl] text-xs font-semibold tracking-[0.2em]">{title}</span>
        <span className="[writing-mode:vertical-rl] text-base font-bold tracking-wide">{discountPercentage}% OFF</span>
      </button>
    </div>
  )
}
