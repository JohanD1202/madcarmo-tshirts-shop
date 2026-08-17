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
import { getNewsletterPromoAutoShownSnapshot, markNewsletterPromoAutoShown } from '@/lib/newsletter/newsletter_promo_seen_store'
import type { NewsletterPromoConfig } from '@/types/newsletter_promo'

type NewsletterPromoProps = {
  config: NewsletterPromoConfig
}

// El auto-open al cargar el sitio SOLO corresponde en el home ('/') — ver
// requisito "el aviso solo debe aparecer una vez al inicio de la página
// web" / "en /hombre, /sale, /gorras o cualquier otra sección NO debe
// aparecer". A propósito una lista de PERMITIDOS de un solo elemento (no
// una lista de excluidos): con una lista de excluidos, cualquier ruta nueva
// que se agregue a futuro (o cualquiera que ya exista y no esté en la
// lista, como /hombre, /sale o /gorras) queda habilitada por default. La
// barra lateral y el modal siguen disponibles en cualquier ruta igual que
// hoy (no se ocultan); solo el auto-open queda restringido al home.
function canAutoOpen(pathname: string): boolean {
  return pathname === '/'
}

// Orquesta la barra lateral + el modal de "SUSCRÍBETE — X% OFF" (ver
// requisito de la tarea), y además abre el modal automáticamente la primera
// vez que se carga el sitio (ver requisito "una única vez al entrar por
// primera vez, nunca más — ni al recargar, ni al navegar entre rutas, ni al
// volver al Home").
//
// CAUSA RAÍZ del bug "reaparece en cada refresh del Home" (ya corregido
// acá): la decisión de auto-abrir dependía de `dismissed`/`autoShown` leídos
// vía useSyncExternalStore, un hook pensado para valores que se RENDERIZAN
// (por diseño, en el primer render/efecto del cliente después de hidratar,
// devuelve SIEMPRE el snapshot de servidor — acá, `false` — para calzar con
// el HTML sin hidratar, y recién se autocorrige al valor real de
// localStorage en un segundo pase). Eso es perfecto para decidir qué pintar
// (la barra lateral, más abajo, sigue usando el hook para eso sin problema:
// un frame de más/menos ahí es invisible). Pero la decisión de auto-abrir
// NO es algo que se renderiza — es una ACCIÓN DE UNA SOLA VEZ dentro de un
// efecto, con un ref-guard que nunca se resetea — así que cuando ese efecto
// corría en el PRIMER pase con el valor `false` desactualizado, ya abría el
// modal y plantaba el guard antes de que la corrección (segundo pase, con
// el valor real `true`) tuviera oportunidad de frenarlo. Con localStorage
// realmente en `true` (auto-open ya mostrado antes), el efecto igual abría
// el modal en cada refresh del Home. La corrección: leer el estado
// persistido con una llamada directa (no un hook) DENTRO del efecto — estas
// funciones (getNewsletterPromoDismissedSnapshot/
// getNewsletterPromoAutoShownSnapshot) ya leyeron localStorage de forma
// síncrona al cargar el módulo, antes de que exista cualquier componente
// montado, así que una llamada directa en el efecto siempre ve el valor
// real, sin el paso intermedio con el default de servidor.
export default function NewsletterPromo({ config }: NewsletterPromoProps) {
  // Vía hook SOLO para decidir qué pintar (la barra lateral, más abajo) —
  // ver comentario de arriba sobre por qué la decisión de auto-abrir no
  // puede depender de este mismo valor.
  const dismissed = useSyncExternalStore(
    subscribeNewsletterPromoDismissed,
    getNewsletterPromoDismissedSnapshot,
    getServerNewsletterPromoDismissedSnapshot
  )
  const { isOpen, open, close } = useNewsletterModal()
  const pathname = usePathname()
  // Guarda que el auto-open ya se evaluó/disparó en ESTE montaje — junto
  // con el flag persistido en localStorage (autoShown), es lo que impide
  // reabrir por cambios de estado, re-renders o remontajes posteriores del
  // mismo componente durante la sesión.
  const autoOpenedRef = useRef(false)

  // Efecto (no el cuerpo del render) a propósito: correr esto después de
  // montar/hidratar evita cualquier diferencia entre el HTML de servidor
  // (modal siempre cerrado) y el primer render de cliente — el modal solo
  // se abre como una acción posterior, nunca como parte del render inicial.
  useEffect(() => {
    if (autoOpenedRef.current) return
    if (!config.enabled || config.subscribed) return
    // Lectura directa, no vía hook — ver comentario de arriba (causa raíz).
    if (getNewsletterPromoDismissedSnapshot() || getNewsletterPromoAutoShownSnapshot()) return
    if (!canAutoOpen(pathname)) return

    autoOpenedRef.current = true
    markNewsletterPromoAutoShown()
    open()
  }, [config.enabled, config.subscribed, pathname, open])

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
