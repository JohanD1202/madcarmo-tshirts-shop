'use client'

import { useEffect, useRef, useSyncExternalStore } from 'react'
import { usePathname } from 'next/navigation'
import NewsletterPromoBar from './NewsletterPromoBar'
import NewsletterPromoModal from './NewsletterPromoModal'
import { useNewsletterModal } from '@/contexts/NewsletterModalContext'
import {
  subscribeNewsletterPromoDismissed,
  getNewsletterPromoDismissedSnapshot,
  getServerNewsletterPromoDismissedSnapshot,
  dismissNewsletterPromo,
} from '@/lib/newsletter/newsletter_promo_dismissed_store'
import type { NewsletterPromoConfig } from '@/types/newsletter_promo'

type NewsletterPromoProps = {
  config: NewsletterPromoConfig
}

// Rutas donde el auto-open al cargar el sitio no corresponde: checkout
// (interrumpiría una compra en curso, ver requisito "no debe interferir con
// el checkout"), el panel de administración (no es una visita de compra), y
// las páginas que ya son del propio Newsletter (login/registro/recuperación
// tampoco son el momento — hay un formulario esperando foco). La barra
// lateral y el modal siguen disponibles ahí igual que hoy (no se ocultan);
// solo el auto-open se salta estas rutas.
const AUTO_OPEN_EXCLUDED_PREFIXES = ['/admin', '/carrito', '/login', '/registro', '/recuperar-contrasena', '/newsletter']

function isAutoOpenExcluded(pathname: string): boolean {
  return AUTO_OPEN_EXCLUDED_PREFIXES.some((prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`))
}

// Orquesta la barra lateral + el modal de "SUSCRÍBETE — X% OFF" (ver
// requisito de la tarea), y además abre el modal automáticamente la primera
// vez que se carga el sitio en esta pestaña (ver requisito "lo primero que
// debe aparecer"). Tres estados en juego, cada uno con su propio alcance a
// propósito:
//   - `dismissed`: cierre de la barra lateral, persistido en localStorage
//     (mismo patrón useSyncExternalStore que el carrito) — sobrevive
//     recargas y sesiones futuras.
//   - `isOpen` (NewsletterModalContext): si el modal está abierto ahora
//     mismo — compartido con AnnouncementBar y NewsletterPromoBar, así
//     cualquiera de los tres triggers abre el mismo modal.
//   - `autoOpenedRef`: si YA se auto-abrió en esta instancia del componente
//     (equivale a "esta carga de página" — layout.tsx no remonta este
//     componente entre navegaciones internas de Next, así que un simple ref
//     ya alcanza para "una sola vez por carga, nunca en la misma
//     navegación" sin necesitar sessionStorage).
// Montado una sola vez en app/layout.tsx, igual que CartDrawer/FloatingWhatsAppButton.
export default function NewsletterPromo({ config }: NewsletterPromoProps) {
  const dismissed = useSyncExternalStore(
    subscribeNewsletterPromoDismissed,
    getNewsletterPromoDismissedSnapshot,
    getServerNewsletterPromoDismissedSnapshot
  )
  const { isOpen, open, close } = useNewsletterModal()
  const pathname = usePathname()
  const autoOpenedRef = useRef(false)

  // Efecto (no el cuerpo del render) a propósito: correr esto después de
  // montar/hidratar evita cualquier diferencia entre el HTML de servidor
  // (modal siempre cerrado) y el primer render de cliente — el modal solo
  // se abre como una acción posterior, nunca como parte del render inicial.
  useEffect(() => {
    if (autoOpenedRef.current) return
    if (!config.enabled || config.subscribed || dismissed) return
    if (isAutoOpenExcluded(pathname)) return

    autoOpenedRef.current = true
    open()
  }, [config.enabled, config.subscribed, dismissed, pathname, open])

  if (!config.enabled) return null

  return (
    <>
      {!dismissed && !config.subscribed && (
        <NewsletterPromoBar
          title={config.title}
          discountPercentage={config.discountPercentage}
          onOpen={open}
          onDismiss={dismissNewsletterPromo}
        />
      )}

      <NewsletterPromoModal open={isOpen} onClose={close} config={config} />
    </>
  )
}
