'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronLeft, Menu, X } from 'lucide-react'
import type { HeaderNavGender, HeaderNavProductType } from '@/lib/services/header_nav_service'
import { GENDER_BASE_PATHS } from '@/lib/constants/gender_paths'
import { collectionHref, productTypeBasePath } from '@/lib/navigation/header_nav_links'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type MobileNavMenuProps = {
  // Mismo navData que ya recibe Header.tsx desde app/layout.tsx (ver
  // getHeaderNavData) — nunca se recalcula ni se duplica acá, este
  // componente solo lo presenta en formato acordeón de 2 niveles.
  navData: HeaderNavGender[]
}

// Segundo nivel: tipo de producto (Camisetas/Gorras/Combos) con sus
// colecciones colapsables — un disclosure simple por tipo, varios pueden
// estar abiertos a la vez.
function ProductTypeDisclosure({
  productType,
  genderSlug,
  genderBasePath,
  onNavigate,
}: {
  productType: HeaderNavProductType
  genderSlug: string
  genderBasePath: string
  onNavigate: () => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="border-b border-gray-100 dark:border-gray-800">
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        aria-expanded={expanded}
        className="flex w-full items-center justify-between py-3 text-sm font-medium"
      >
        {productType.label}
        <ChevronDown size={18} className={`transition-transform ${expanded ? 'rotate-180' : ''}`} />
      </button>

      {expanded && (
        <div className="flex flex-col pb-2 pl-3">
          {productType.collections.map((collection) => (
            <Link
              key={collection.id}
              href={collectionHref(productType.type, genderSlug, genderBasePath, collection.slug)}
              onClick={onNavigate}
              className="py-2 text-sm text-gray-600 dark:text-gray-400"
            >
              {collection.name}
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}

// Vista de segundo nivel para un género: "Ver todo" + un disclosure por
// tipo de producto disponible (ya filtrados por header_nav_service.ts — un
// género sin cierto tipo simplemente no aparece acá, sin lógica adicional).
// El nombre del género es solo informativo (no es un Link, ver requisito).
function GenderDetail({
  gender,
  onBack,
  onNavigate,
}: {
  gender: HeaderNavGender
  onBack: () => void
  onNavigate: () => void
}) {
  const basePath = GENDER_BASE_PATHS[gender.slug] ?? `/${gender.slug}`

  return (
    <div>
      <div className="flex items-center gap-2 border-b border-gray-100 px-4 py-4 dark:border-gray-800">
        <button
          type="button"
          onClick={onBack}
          aria-label="Volver a las secciones"
          className="-ml-1.5 rounded-full p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800"
        >
          <ChevronLeft size={20} />
        </button>
        <span className="text-sm font-semibold uppercase tracking-wide">{gender.name}</span>
      </div>

      <div className="px-4">
        <Link href={productTypeBasePath('tshirt', gender.slug, basePath)} onClick={onNavigate} className="block border-b border-gray-100 py-3 font-medium dark:border-gray-800">
          Ver todo
        </Link>

        {gender.productTypes.map((productType) => (
          <ProductTypeDisclosure
            key={productType.type}
            productType={productType}
            genderSlug={gender.slug}
            genderBasePath={basePath}
            onNavigate={onNavigate}
          />
        ))}
      </div>
    </div>
  )
}

// Menú hamburguesa móvil — botón + drawer a pantalla completa desde la
// izquierda, mismo patrón de foco/Escape/scroll-lock ya usado por
// CartDrawer.tsx/SizeGuideModal.tsx/NewsletterPromoModal.tsx (X arriba,
// click afuera cierra, Tab queda atrapado adentro). Reutiliza exactamente
// GENDER_BASE_PATHS y las mismas funciones de href que ya usa el dropdown
// desktop (ver GenderNavLink en Header.tsx) — nunca duplica la información
// de tipos/colecciones, solo cambia cómo se navega entre niveles (acordeón
// en vez de hover).
export default function MobileNavMenu({ navData }: MobileNavMenuProps) {
  const [open, setOpen] = useState(false)
  const [activeGenderSlug, setActiveGenderSlug] = useState<string | null>(null)
  const panelRef = useRef<HTMLDivElement>(null)

  // Al cerrar (por cualquier vía), la próxima apertura vuelve siempre a la
  // lista principal de secciones — mismo criterio "reset en el handler de
  // cierre, no en un efecto/render" que SizeGuideModal.tsx.
  const handleClose = useCallback(() => {
    setOpen(false)
    setActiveGenderSlug(null)
  }, [])

  useEffect(() => {
    if (!open) return

    const panel = panelRef.current
    if (!panel) return

    const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ;(focusable[0] ?? panel).focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        handleClose()
        return
      }

      if (event.key !== 'Tab' || !panel) return

      const focusableItems = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      if (focusableItems.length === 0) return

      const first = focusableItems[0]
      const last = focusableItems[focusableItems.length - 1]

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
  }, [open, handleClose])

  useEffect(() => {
    if (!open) return

    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [open])

  const activeGender = navData.find((gender) => gender.slug === activeGenderSlug) ?? null

  return (
    <>
      <button
        type="button"
        aria-label="Abrir menú"
        aria-haspopup="dialog"
        aria-expanded={open}
        onClick={() => setOpen(true)}
        className="inline-flex items-center justify-center rounded-full p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800"
      >
        <Menu size={20} />
      </button>

      <div className={`fixed inset-0 z-[110] ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
        <div
          onClick={handleClose}
          className={`absolute inset-0 bg-black/50 transition-opacity duration-300 ${open ? 'opacity-100' : 'opacity-0'}`}
        />

        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
          tabIndex={-1}
          className={`absolute left-0 top-0 h-full w-full max-w-xs overflow-y-auto bg-white shadow-2xl outline-none transition-transform duration-300 ease-out dark:bg-gray-900 ${
            open ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="flex items-center justify-between px-4 py-4">
            <span className="text-lg font-semibold tracking-wide" style={{ fontFamily: 'Fredoka' }}>
              Madcarmo
            </span>
            <button
              type="button"
              aria-label="Cerrar menú"
              onClick={handleClose}
              className="rounded-full p-1.5 hover:bg-gray-100 dark:hover:bg-gray-800"
            >
              <X size={20} />
            </button>
          </div>

          {activeGender ? (
            <GenderDetail gender={activeGender} onBack={() => setActiveGenderSlug(null)} onNavigate={handleClose} />
          ) : (
            <nav className="flex flex-col px-4 pb-6">
              {navData.map((gender) => (
                <button
                  key={gender.slug}
                  type="button"
                  onClick={() => setActiveGenderSlug(gender.slug)}
                  className="flex items-center justify-between border-b border-gray-100 py-3 text-left text-base font-medium dark:border-gray-800"
                >
                  {gender.name}
                  <ChevronDown size={18} className="-rotate-90" />
                </button>
              ))}

              <Link href="/gorras" onClick={handleClose} className="border-b border-gray-100 py-3 text-base font-medium dark:border-gray-800">
                Gorras
              </Link>
              <Link href="/combos" onClick={handleClose} className="border-b border-gray-100 py-3 text-base font-medium dark:border-gray-800">
                Combos
              </Link>
              {/* "Ayuda": en móvil sustituye al botón que en tablet/escritorio
                  vive en la AnnouncementBar. Mismo destino (/centro-de-ayuda) y
                  mismo estilo de fila que Gorras/Combos. */}
              <Link href="/centro-de-ayuda" onClick={handleClose} className="border-b border-gray-100 py-3 text-base font-medium dark:border-gray-800">
                Ayuda
              </Link>
              <Link href="/sale" onClick={handleClose} className="py-3 text-base font-medium text-red-600 dark:text-red-500">
                Sale
              </Link>
            </nav>
          )}
        </div>
      </div>
    </>
  )
}
