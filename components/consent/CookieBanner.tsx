'use client'

import { useEffect, useRef, useState, useSyncExternalStore } from 'react'
import Link from 'next/link'
import { X } from 'lucide-react'
import {
  subscribeConsent,
  getConsentSnapshot,
  subscribeConsentPreferences,
  getConsentPreferencesOpenSnapshot,
  getServerConsentPreferencesOpenSnapshot,
  setConsent,
  closeConsentPreferences,
} from '@/lib/consent/consent_store'
import type { ConsentState } from '@/lib/constants/consent'

type CookieBannerProps = {
  // Estado leído de la cookie `madcarmo_consent` server-side en
  // app/layout.tsx. Se usa como snapshot de servidor de useSyncExternalStore
  // para que un visitante que ya decidió NO vea un parpadeo del aviso al
  // hidratar (mismo criterio que ThemeProvider con initialTheme).
  initialState: ConsentState
}

// Aviso de cookies de Madcarmo. Barra inferior, no modal — NUNCA bloquea la
// tienda ni atrapa el foco: el visitante puede seguir navegando y comprando
// sin decidir. Solo hay una categoría no esencial (medición GA4), así que
// solo hay 2 acciones: "Aceptar" o "Rechazar". Mientras no decide, GA4
// arranca en 'denied' vía Consent Mode v2 (ver
// components/analytics/GoogleTagManager.tsx).
//
// Se muestra si el visitante todavía no decidió (state === 'unset') o si
// pidió revisar su decisión con "Configurar cookies" del footer
// (preferencesOpen). La decisión se guarda en la cookie `madcarmo_consent`
// (+ espejo en localStorage) — no vuelve a aparecer sola tras una decisión
// válida hasta que la cookie caduque (180 días) o cambie CONSENT_VERSION.
export default function CookieBanner({ initialState }: CookieBannerProps) {
  const state = useSyncExternalStore(subscribeConsent, getConsentSnapshot, () => initialState)
  const preferencesOpen = useSyncExternalStore(
    subscribeConsentPreferences,
    getConsentPreferencesOpenSnapshot,
    getServerConsentPreferencesOpenSnapshot
  )

  const shouldShow = state === 'unset' || preferencesOpen

  // Solo animación de entrada (deslizar hacia arriba). El setState va dentro
  // de requestAnimationFrame, nunca síncrono en el cuerpo del efecto.
  const [entered, setEntered] = useState(false)
  const dialogRef = useRef<HTMLElement | null>(null)

  useEffect(() => {
    const raf = requestAnimationFrame(() => setEntered(shouldShow))
    return () => cancelAnimationFrame(raf)
  }, [shouldShow])

  // Al reabrir para revisar la decisión (desde el footer), llevar el foco al
  // aviso para que sea alcanzable por teclado/lector de pantalla. En la
  // primera visita no se roba el foco (el visitante puede estar leyendo la
  // página); el aviso es igualmente tabulable.
  useEffect(() => {
    if (preferencesOpen && shouldShow) dialogRef.current?.focus()
  }, [preferencesOpen, shouldShow])

  if (!shouldShow) return null

  const isReviewing = state !== 'unset'

  return (
    <section
      ref={dialogRef}
      role="region"
      aria-label="Aviso de cookies"
      tabIndex={-1}
      className={`fixed inset-x-0 bottom-0 z-50 border-t border-gray-200 bg-white text-black shadow-[0_-8px_30px_rgba(0,0,0,0.08)] outline-none transition-transform duration-300 ease-out motion-reduce:transition-none dark:border-white/10 dark:bg-gray-900 dark:text-white ${
        entered ? 'translate-y-0' : 'translate-y-full'
      }`}
    >
      <div className="mx-auto flex max-w-5xl flex-col gap-4 px-6 py-5 md:flex-row md:items-center md:justify-between md:gap-8 md:py-4">
        <div className="flex-1 text-sm leading-relaxed text-gray-700 dark:text-gray-300">
          <p>
            Usamos cookies y tecnologías similares. Las{' '}
            <span className="font-medium text-black dark:text-white">necesarias</span> hacen funcionar la
            tienda (sesión, carrito, preferencias) y siempre están activas. Las de{' '}
            <span className="font-medium text-black dark:text-white">analítica</span> (Google Analytics 4)
            nos ayudan a entender el uso del sitio y solo se activan si las aceptas.{' '}
            <Link
              href="/politicas#cookies"
              className="underline underline-offset-2 hover:text-black dark:hover:text-white"
            >
              Más información
            </Link>
            .
          </p>
        </div>

        <div className="flex shrink-0 items-center gap-3">
          <button
            type="button"
            onClick={() => setConsent('denied')}
            className="rounded-full border border-gray-300 px-5 py-2.5 text-sm font-medium transition hover:border-black hover:bg-gray-50 dark:border-white/25 dark:hover:border-white dark:hover:bg-white/10"
          >
            Rechazar
          </button>
          <button
            type="button"
            onClick={() => setConsent('granted')}
            className="rounded-full bg-black px-6 py-2.5 text-sm font-medium text-white transition hover:bg-gray-800 dark:bg-white dark:text-black dark:hover:bg-gray-200"
          >
            Aceptar
          </button>

          {isReviewing && (
            <button
              type="button"
              aria-label="Cerrar aviso de cookies"
              onClick={closeConsentPreferences}
              className="ml-1 flex h-8 w-8 items-center justify-center rounded-full text-gray-500 transition hover:bg-gray-100 hover:text-black dark:text-gray-400 dark:hover:bg-white/10 dark:hover:text-white"
            >
              <X size={16} />
            </button>
          )}
        </div>
      </div>
    </section>
  )
}
