'use client'

import { useEffect, useRef } from 'react'
import { X } from 'lucide-react'
import NewsletterSubscribeForm from './NewsletterSubscribeForm'
import type { NewsletterPromoConfig } from '@/lib/constants/newsletter_promo'

const FOCUSABLE_SELECTOR =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])'

type NewsletterPromoModalProps = {
  open: boolean
  onClose: () => void
  config: NewsletterPromoConfig
}

// Popup promocional del Newsletter (20% OFF, ver referencia visual de la
// tarea). Reutiliza NewsletterSubscribeForm (variant="account": mismo
// input, mismas validaciones, mismos checkboxes/enlaces de consentimiento,
// mismo botón SUSCRIBIRME, mismo estado "revisa tu correo" y misma Server
// Action que ya usan el Footer y Mi Cuenta) — este modal es únicamente una
// tercera puerta de entrada al mismo sistema de suscripción, nunca un
// segundo sistema de Newsletter.
//
// Mismo patrón de foco/Escape/scroll-lock que components/cart/CartDrawer.tsx.
// Montado siempre por NewsletterPromo.tsx (no condicionalmente): así se
// puede animar tanto la entrada como la salida con `open`, igual que
// CartDrawer con su propio isOpen.
export default function NewsletterPromoModal({ open, onClose, config }: NewsletterPromoModalProps) {
  const panelRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!open) return

    const panel = panelRef.current
    if (!panel) return

    const focusable = panel.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
    ;(focusable[0] ?? panel).focus()

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        onClose()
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
  }, [open, onClose])

  useEffect(() => {
    if (!open) return

    const original = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.body.style.overflow = original
    }
  }, [open])

  return (
    <div className={`fixed inset-0 z-50 ${open ? '' : 'pointer-events-none'}`} aria-hidden={!open}>
      <div
        onClick={onClose}
        className={`absolute inset-0 bg-black/50 transition-opacity duration-300 motion-reduce:transition-none ${
          open ? 'opacity-100' : 'opacity-0'
        }`}
      />

      <div className="absolute inset-0 flex items-center justify-center p-4">
        <div
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-labelledby="newsletter-promo-title"
          tabIndex={-1}
          className={`relative flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl outline-none transition-all duration-300 ease-out motion-reduce:transition-none dark:bg-gray-900 sm:flex-row ${
            open ? 'translate-y-0 scale-100 opacity-100' : 'translate-y-2 scale-95 opacity-0'
          }`}
          onClick={(e) => e.stopPropagation()}
        >
          <button
            type="button"
            aria-label="Cerrar"
            onClick={onClose}
            className="absolute right-3 top-3 z-10 flex h-8 w-8 items-center justify-center rounded-full bg-white/90 text-gray-500 shadow transition hover:text-black dark:bg-gray-800/90 dark:text-gray-300 dark:hover:text-white"
          >
            <X size={16} />
          </button>

          {/* Imagen placeholder — reemplazable poniendo el archivo real en
              la ruta de config.image (ver lib/constants/newsletter_promo.ts).
              background-image (nunca <img>) sobre un background-color de
              respaldo: son propiedades CSS distintas, así que mientras el
              archivo no exista (404) el color de respaldo sigue
              mostrándose — nunca un ícono de imagen rota ni un hueco en
              blanco. Un className con backgroundImage inline al mismo
              tiempo pisaría el color (misma propiedad), por eso el
              respaldo va en bg-gray-100/800, no en un gradiente. */}
          <div
            className="hidden shrink-0 bg-gray-100 dark:bg-gray-800 sm:block sm:w-2/5"
            style={{ backgroundImage: `url(${config.image})`, backgroundSize: 'cover', backgroundPosition: 'center' }}
          />

          <div className="flex-1 overflow-y-auto p-6 sm:p-8">
            {/* Contenedor para centrar solo el texto */}
            <div className="flex flex-col items-center text-center">
              <p className="text-xs font-semibold uppercase tracking-[0.2em] text-gray-700 dark:text-gray-400">{config.title} Y RECIBE</p>
              <p id="newsletter-promo-title" className="mt-1 text-2xl font-medium leading-tight text-black dark:text-white sm:text-2xl">
                {config.discountPercentage}% DE DESCUENTO
              </p>
              <p className="mt-1 text-sm text-gray-700 dark:text-gray-400">en tu próxima compra</p>
            </div>

            <div className="mt-6">
              <NewsletterSubscribeForm variant="account" />
            </div>
          </div>

        </div>
      </div>
    </div>
  )
}
