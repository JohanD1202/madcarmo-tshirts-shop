'use client'

import { useState, useEffect, useRef } from 'react'
import Link from 'next/link'
import { Plus, Layers, X } from 'lucide-react'

// Botón flotante de acciones para MÓVIL (`md:hidden`) — reemplaza en
// pantallas pequeñas a la fila de botones de la cabecera de Admin ->
// Camisetas / Gorras (que pasa a ser `hidden md:flex`). No agrega ni
// cambia ninguna acción: cada opción es el MISMO <Link> (mismo href, misma
// navegación, mismo icono) que el botón de escritorio correspondiente,
// solo que agrupado detrás de un disparador circular en la esquina
// inferior izquierda. Cerrar: click en una opción, click afuera o Escape
// (mismo patrón que el menú de perfil móvil del Header).
const ICONS = { plus: Plus, layers: Layers } as const

export type AdminMobileFabAction = {
  href: string
  label: string
  icon: keyof typeof ICONS
}

export default function AdminMobileActionsFab({ actions }: { actions: AdminMobileFabAction[] }) {
  const [open, setOpen] = useState(false)
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    function handlePointerDown(event: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) {
        setOpen(false)
      }
    }
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') setOpen(false)
    }

    document.addEventListener('mousedown', handlePointerDown)
    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.removeEventListener('mousedown', handlePointerDown)
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open])

  return (
    <div
      ref={containerRef}
      className="md:hidden fixed bottom-6 left-6 z-40 flex flex-col-reverse items-start gap-3"
    >
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label="Acciones"
        aria-haspopup="menu"
        aria-expanded={open}
        className="flex h-14 w-14 items-center justify-center rounded-full bg-black text-white shadow-lg transition hover:bg-gray-800 active:scale-95 dark:bg-white dark:text-black"
      >
        {open ? <X size={22} /> : <Plus size={22} />}
      </button>

      {open && (
        <div role="menu" className="flex flex-col gap-2">
          {actions.map((action) => {
            const Icon = ICONS[action.icon]
            return (
              <Link
                key={action.href}
                href={action.href}
                role="menuitem"
                onClick={() => setOpen(false)}
                className="flex items-center gap-2 whitespace-nowrap rounded-full border border-gray-200 bg-white px-4 py-2.5 text-sm font-medium text-black shadow-lg dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
              >
                <Icon size={16} />
                {action.label}
              </Link>
            )
          })}
        </div>
      )}
    </div>
  )
}
