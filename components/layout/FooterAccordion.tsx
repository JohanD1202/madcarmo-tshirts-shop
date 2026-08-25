'use client'

import { ChevronDown } from 'lucide-react'

type FooterAccordionProps = {
  title: string
  isOpen: boolean
  onToggle: () => void
  children: React.ReactNode
}

// Sin estado propio a propósito: isOpen/onToggle vienen del padre (Footer),
// que solo permite un id "abierto" a la vez — así "abrir uno cierra los
// demás" es una propiedad del estado compartido, no algo que cada acordeón
// tenga que coordinar entre sí.
export default function FooterAccordion({ title, isOpen, onToggle, children }: FooterAccordionProps) {
  return (
    <div className="border-b border-gray-200 dark:border-white/10 md:border-none">
      <button
        type="button"
        onClick={onToggle}
        aria-expanded={isOpen}
        className="flex w-full items-center justify-between py-4 text-left text-sm font-semibold uppercase tracking-wide text-black dark:text-white md:pointer-events-none md:cursor-default md:pb-3"
      >
        {title}
        <ChevronDown
          size={18}
          className={`transition-transform md:hidden ${isOpen ? 'rotate-180' : ''}`}
        />
      </button>

      <div className={`overflow-hidden transition-[max-height] duration-300 md:!max-h-none md:overflow-visible ${isOpen ? 'max-h-96' : 'max-h-0'}`}>
        <div className="flex flex-col gap-3 pb-4 text-sm text-gray-600 dark:text-gray-300 md:pb-0">{children}</div>
      </div>
    </div>
  )
}
