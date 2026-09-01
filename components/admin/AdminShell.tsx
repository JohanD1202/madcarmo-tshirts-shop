'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { Menu, X } from 'lucide-react'
import { ADMIN_NAV_LINKS, isAdminNavLinkActive } from './adminNav'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

// Lista de enlaces del panel — misma pieza para la barra lateral fija de
// escritorio y para el drawer de tablet/móvil, así el orden y los estilos
// nunca se duplican. `onNavigate` cierra el drawer al elegir una sección.
function AdminNavList({ pathname, onNavigate }: { pathname: string; onNavigate?: () => void }) {
  return (
    <nav className="flex flex-col gap-1 p-4">
      {ADMIN_NAV_LINKS.map(({ href, label, icon: Icon }) => {
        const active = isAdminNavLinkActive(href, pathname)
        return (
          <Link
            key={href}
            href={href}
            onClick={onNavigate}
            aria-current={active ? 'page' : undefined}
            className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm transition ${
              active
                ? 'bg-gray-100 dark:bg-gray-800 text-black dark:text-white font-medium'
                : 'text-gray-700 dark:text-gray-300 hover:bg-gray-100 dark:hover:bg-gray-800'
            }`}
          >
            <Icon size={18} className="shrink-0" />
            {label}
          </Link>
        )
      })}
    </nav>
  )
}

// Estructura del Panel Admin (Fase Responsive):
//   - Escritorio (lg+): barra lateral fija de 256px, idéntica a la anterior.
//   - Tablet y móvil (< lg): la barra lateral se oculta y su navegación pasa
//     a un menú hamburguesa (drawer que entra desde la izquierda). Mismo
//     patrón de foco/Escape/scroll-lock/click-afuera que
//     components/layout/MobileNavMenu.tsx del storefront.
// Ninguna funcionalidad del panel se elimina ni se oculta por tamaño de
// pantalla: solo cambia cómo se llega a cada sección. El padding del área de
// contenido también se reduce en pantallas pequeñas para no comerse el
// ancho útil.
export default function AdminShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname()
  const [open, setOpen] = useState(false)
  const panelRef = useRef<HTMLDivElement>(null)

  const close = useCallback(() => setOpen(false), [])

  // Al cambiar de ruta (el usuario eligió una sección, o navegó con los
  // gestos atrás/adelante del navegador) el drawer se cierra solo. Ajuste de
  // estado durante el render — patrón oficial de React para "resetear al
  // cambiar una entrada", el mismo que usa GalleryLightbox.tsx; corre una
  // sola vez por cambio de `pathname`, sin render en cascada de un efecto.
  const [lastPathname, setLastPathname] = useState(pathname)
  if (pathname !== lastPathname) {
    setLastPathname(pathname)
    setOpen(false)
  }

  // Escape + trampa de foco mientras el drawer está abierto.
  useEffect(() => {
    if (!open) return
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
  }, [open, close])

  // Bloqueo de scroll del body mientras el drawer está abierto.
  useEffect(() => {
    if (!open) return
    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [open])

  return (
    <div className="flex min-h-screen bg-gray-100 dark:bg-gray-950">
      {/* Barra lateral fija — solo escritorio */}
      <aside className="hidden lg:flex w-64 shrink-0 bg-white dark:bg-gray-900 border-r dark:border-gray-800 flex-col">
        <div className="px-6 py-5 border-b dark:border-gray-800">
          <span className="text-lg font-semibold tracking-wide">Madcarmo Admin</span>
        </div>
        <AdminNavList pathname={pathname} />
      </aside>

      {/* Columna de contenido */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Barra superior con hamburguesa — tablet y móvil. No es sticky a
            propósito: el storefront ya monta su propio header sticky encima
            de /admin y dos barras fijas se solaparían. */}
        <div className="lg:hidden flex items-center gap-3 bg-white dark:bg-gray-900 border-b dark:border-gray-800 px-4 py-3">
          <button
            type="button"
            aria-label="Abrir menú del panel"
            aria-haspopup="dialog"
            aria-expanded={open}
            onClick={() => setOpen(true)}
            className="inline-flex items-center justify-center rounded-lg p-2 -ml-1 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
          >
            <Menu size={20} />
          </button>
          <span className="text-base font-semibold tracking-wide">Madcarmo Admin</span>
        </div>

        <main className="flex-1 min-w-0 p-4 sm:p-6 lg:p-8">{children}</main>
      </div>

      {/* Drawer de navegación — tablet y móvil */}
      <div
        className={`lg:hidden fixed inset-0 z-[120] ${open ? '' : 'pointer-events-none'}`}
        aria-hidden={!open}
      >
        <div
          onClick={close}
          className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${
            open ? 'opacity-100' : 'opacity-0'
          }`}
        />

        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menú del Panel Admin"
          tabIndex={-1}
          className={`absolute left-0 top-0 h-full w-full max-w-xs overflow-y-auto bg-white shadow-2xl outline-none transition-transform duration-300 ease-out dark:bg-gray-900 ${
            open ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between px-4 py-4 border-b dark:border-gray-800">
            <span className="text-lg font-semibold tracking-wide">Madcarmo Admin</span>
            <button
              type="button"
              aria-label="Cerrar menú"
              onClick={close}
              className="rounded-lg p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800 transition"
            >
              <X size={20} />
            </button>
          </div>
          <AdminNavList pathname={pathname} onNavigate={close} />
        </div>
      </div>
    </div>
  )
}
