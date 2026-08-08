'use client'

import { useState } from 'react'
import { ChevronDown } from 'lucide-react'

type AccordionProps = {
  title: React.ReactNode
  children: React.ReactNode
  defaultOpen?: boolean
}

export default function Accordion({ title, children, defaultOpen = false }: AccordionProps) {
  const [open, setOpen] = useState(defaultOpen)

  return (
    <div className="border rounded-2xl overflow-hidden">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="w-full flex items-center justify-between px-5 py-4 text-sm font-medium hover:bg-gray-50 transition"
      >
        {title}
        <ChevronDown size={18} className={`transition-transform ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div className="px-5 pb-5 text-sm text-gray-700 leading-relaxed">
          {children}
        </div>
      )}
    </div>
  )
}
