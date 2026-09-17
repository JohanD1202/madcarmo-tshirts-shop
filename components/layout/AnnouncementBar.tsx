'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { useNewsletterModal } from '@/contexts/NewsletterModalContext'
import { FREE_SHIPPING_THRESHOLD } from '@/lib/cart/cart_constants'

// Cuánto tiempo queda cada mensaje centrado y quieto antes de empezar a
// deslizarse — tiempo de lectura, deliberadamente generoso (ver requisito
// "más tiempo de lectura antes de iniciar la transición").
const MESSAGE_DISPLAY_MS = 5000
// Duración del desplazamiento en sí — deliberadamente lenta para que se
// note con claridad (ver requisito "la animación debe ser claramente
// visible"). Debe coincidir EXACTAMENTE con los "1000ms" hardcodeados en las
// clases `animate-[...]` de barContent más abajo (mismo criterio que
// CartDrawer.tsx: la duración de la animación CSS vive en la clase Tailwind
// como valor arbitrario — no se puede interpolar una variable JS ahí sin
// romper el escaneo estático de Tailwind — así que este número solo
// controla el `setTimeout` que conmuta de vuelta al estado de reposo, y
// debe mantenerse igual al de las clases a mano).
const SLIDE_DURATION_MS = 1000

type MessageKey = 'shipping' | 'newsletter'

type AnnouncementBarProps = {
  // Único punto donde se resuelve el % (ver getNewsletterPromoConfig) — este
  // componente nunca hardcodea el 20%, solo lo muestra.
  newsletterDiscountPercentage: number
}

// El mensaje de envío gratis (ver `messages` más abajo) es más largo que el
// del Newsletter y no cabe en una sola línea en móvil sin truncarse a la
// mitad — en vez de acortar el texto, se le permite ocupar hasta 2 líneas
// SOLO en móvil (line-clamp-2, sin truncate) con una fuente más compacta;
// desde `sm:` (640px) hay espacio de sobra y vuelve al comportamiento
// original de una sola línea con truncate como red de seguridad. La altura
// de la barra (ver `h-[...]` en barContent) y el offset sticky del navbar
// que va justo debajo (Header.tsx) se ajustan en el mismo breakpoint.
const TEXT_CLASSNAME =
  'line-clamp-2 px-4 text-center text-[11px] leading-snug font-normal text-gray-700 dark:text-gray-200 sm:line-clamp-none sm:truncate sm:px-14 sm:text-base sm:leading-normal sm:tracking-wide'

// Reemplaza la barra superior estática por defecto del Header (ver
// Header.tsx: solo se monta cuando NO hay campaña activa — con campaña,
// CampaignCountdownBar sigue ocupando ese lugar sin cambios). Alterna en
// loop infinito entre el mensaje de envío gratis y el del Newsletter, con
// un desplazamiento horizontal (ticker): el mensaje vigente sale por la
// izquierda mientras el siguiente entra desde la derecha, simultáneamente.
//
// A diferencia de CampaignHeroCarousel (que anima vía transición CSS
// condicional + doble requestAnimationFrame), acá se usa una animación por
// @keyframes (ver announcement-slide-out/in en app/globals.css, mismo
// mecanismo que CartDrawer usa para cart-drawer-item-in): al montar los
// paneles salientes/entrantes con `animate-[...]`, la animación arranca de
// forma inmediata y confiable en cuanto React los inserta en el DOM, sin
// depender de forzar un paint intermedio — el desplazamiento completo del
// ancho de la barra queda garantizado y siempre visible.
export default function AnnouncementBar({ newsletterDiscountPercentage }: AnnouncementBarProps) {
  const { open: openNewsletterModal } = useNewsletterModal()

  const messages: { key: MessageKey; text: string }[] = [
    {
      key: 'shipping',
      text: `ENVÍO GRATIS a TULUA o por compras iguales o superiores desde $${FREE_SHIPPING_THRESHOLD.toLocaleString('es-CO')}.`,
    },
    {
      key: 'newsletter',
      text: `Recibe ${newsletterDiscountPercentage}% OFF suscribiéndote a nuestro NEWSLETTER`,
    },
  ]

  const [index, setIndex] = useState(0)
  // true durante los SLIDE_DURATION_MS en que ambos paneles (saliente +
  // entrante) están montados y animándose; false en reposo (un solo panel
  // centrado, quieto, durante MESSAGE_DISPLAY_MS).
  const [sliding, setSliding] = useState(false)
  // Lectura síncrona de prefers-reduced-motion (no vía CSS motion-reduce en
  // este caso): con reduced motion, el ciclo salta directo de un índice al
  // siguiente sin pasar por la fase `sliding` — nunca se montan los paneles
  // animados, en vez de montarlos y luego anularles la animación por CSS.
  const reducedMotionRef = useRef(false)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    reducedMotionRef.current = query.matches
    const handleChange = (event: MediaQueryListEvent) => {
      reducedMotionRef.current = event.matches
    }
    query.addEventListener('change', handleChange)
    return () => query.removeEventListener('change', handleChange)
  }, [])

  useEffect(() => {
    if (messages.length < 2) return

    const intervalId = setInterval(() => {
      if (reducedMotionRef.current) {
        setIndex((i) => (i + 1) % messages.length)
        return
      }

      setSliding(true)
      window.setTimeout(() => {
        setIndex((i) => (i + 1) % messages.length)
        setSliding(false)
      }, SLIDE_DURATION_MS)
    }, MESSAGE_DISPLAY_MS + SLIDE_DURATION_MS)

    return () => clearInterval(intervalId)
  }, [messages.length])

  const current = messages[index]
  const next = messages[(index + 1) % messages.length]

  const barContent = (
    <div className="relative h-[56px] w-full overflow-hidden sm:h-[40px]">
      {sliding ? (
        <>
          {/* Saliente: arranca centrado (translateX 0, su posición de
              reposo real, sin salto) y se desliza fuera por la izquierda. */}
          <div
            key={`out-${index}`}
            className="absolute inset-0 flex items-center justify-center motion-reduce:animate-none animate-[announcement-slide-out_1000ms_ease-in-out_forwards]"
          >
            <span className={TEXT_CLASSNAME}>{current.text}</span>
          </div>
          {/* Entrante: arranca fuera de la barra a la derecha y se desliza
              hasta quedar centrado. */}
          <div
            key={`in-${(index + 1) % messages.length}`}
            aria-hidden="true"
            className="absolute inset-0 flex items-center justify-center motion-reduce:animate-none animate-[announcement-slide-in_1000ms_ease-in-out_forwards]"
          >
            <span className={TEXT_CLASSNAME}>{next.text}</span>
          </div>
        </>
      ) : (
        <div className="absolute inset-0 flex items-center justify-center">
          <span className={TEXT_CLASSNAME}>{current.text}</span>
        </div>
      )}
    </div>
  )

  // Toda la ZONA DEL TICKER es clickeable, pero el destino depende de cuál
  // mensaje está visible en este momento (requisito: nunca ambas acciones a
  // la vez) — por eso ese elemento cambia de tipo (Link vs button) según
  // `current.key` en vez de tener dos handlers superpuestos. Ese cambio de
  // tipo solo ocurre cuando `sliding` vuelve a false (la transición ya
  // terminó y `index` ya avanzó), así que nunca interrumpe una animación en
  // curso.
  const tickerClassName = 'block w-full text-left'
  const ticker =
    current.key === 'newsletter' ? (
      <button type="button" onClick={openNewsletterModal} aria-label={current.text} className={tickerClassName}>
        {barContent}
      </button>
    ) : (
      <Link href="/sale" aria-label={current.text} className={tickerClassName}>
        {barContent}
      </Link>
    )

  // sticky top-0 (ver requisito "debe comportarse como la barra principal
  // del Home"): esta barra queda pegada arriba del todo durante el scroll,
  // igual que la fila del navbar de abajo (ver Header.tsx) — mismo z-50 que
  // esa fila (no hay solapamiento real entre ambas: ocupan franjas
  // verticales distintas, ver el `top-[...]` que Header.tsx calcula para el
  // navbar a partir de la altura de esta barra, h-[56px] en móvil / h-[40px]
  // desde `sm:` en barContent — el offset del navbar móvil usa el mismo
  // breakpoint, ver Header.tsx).
  // El contenedor pasó de <a>/<button> a <div> SOLO para poder colgarle el
  // botón "Ayuda" como hermano del ticker (un <a>/<button> no puede anidar
  // otro elemento interactivo); sigue siendo el hijo directo que el Header
  // monta a nivel de <body>, así que su bloque contenedor sticky no cambia y
  // el pegado durante el scroll se mantiene idéntico. La animación
  // (barContent, `sliding`, @keyframes announcement-slide-*) queda intacta.
  return (
    <div className="sticky top-0 z-50 w-full bg-gray-300 text-left dark:bg-black">
      {ticker}

      {/* "Ayuda" — estático y fuera de la animación del ticker: es hermano
          del contenedor animado, nunca hijo, así que ningún desplazamiento lo
          alcanza. Anclado al extremo derecho con fondo propio opaco (mismo
          token gris/negro de la barra) para que el mensaje rotativo se
          deslice por detrás sin encimarse. Navega con el sistema existente
          (<Link> de next).
          En móvil (< md) se oculta: su acceso pasa al menú hamburguesa
          (ver components/layout/MobileNavMenu.tsx). En tablet y escritorio
          (md+) se mantiene exactamente igual que antes. */}
      <Link
        href="/centro-de-ayuda"
        className="absolute inset-y-0 right-0 z-10 hidden items-center bg-gray-300 px-4 text-xs font-medium tracking-wide text-gray-700 underline-offset-2 transition hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-black dark:bg-black dark:text-gray-200 dark:focus-visible:ring-white sm:px-10 sm:text-sm md:flex"
      >
        Ayuda
      </Link>
    </div>
  )
}
