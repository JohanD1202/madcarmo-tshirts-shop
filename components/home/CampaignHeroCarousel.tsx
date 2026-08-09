'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { CampaignHeroMedia as CampaignHeroMediaType } from '@/types/database'
import CampaignHeroMedia from './CampaignHeroMedia'
import CampaignHeroOverlayText from './CampaignHeroOverlayText'

const AUTOPLAY_INTERVAL_MS = 6000
// Duración del desplazamiento horizontal — ni tan rápido que se sienta
// brusco, ni tan lento que estorbe el ritmo del carrusel (mismo valor que
// tenía el fade anterior, ya validado para un Hero de tienda).
const SLIDE_MS = 500
const SALE_HREF = '/sale'

type Direction = 1 | -1

type CampaignHeroCarouselProps = {
  media: CampaignHeroMediaType[]
  title: string | null
  subtitle: string | null
}

type SlideTransition = {
  pendingIndex: number
  direction: Direction
  // 'start': el slide entrante ya está montado pero fuera de pantalla, sin
  // transición CSS todavía (evita que el navegador anime el "salto" a esa
  // posición inicial). 'active': se agrega la transición y ambos slides se
  // mueven a su posición final — ver transitionTo().
  phase: 'start' | 'active'
}

// Carrusel del Hero de campaña, solo para 2-5 elementos (1 elemento se
// muestra sin carrusel, ver HeroSection.tsx). Desplazamiento horizontal real
// vía transform: translateX en vez de fade: durante la transición coexisten
// dos slides (el que sale y el que entra), cada uno ocupando el 100% del
// ancho del contenedor — por eso translateX(±100%) los mueve exactamente un
// ancho completo sin medir el contenedor en JS. Fuera de una transición solo
// se monta 1 slide (mismo criterio que la versión anterior: nunca reproducir
// varios <video> en paralelo, y no montar los 5 heroes de una vez).
//
// Secuencia de una transición (goNext/goPrev/autoplay), toda a través de
// transitionTo():
// 1) Fija pendingIndex + direction y entra en fase 'start': el slide
//    entrante ya está en el DOM pero posicionado fuera de pantalla
//    (translateX 100%/-100% según dirección), sin transición CSS.
// 2) Doble requestAnimationFrame fuerza un pintado en esa posición antes de
//    pasar a fase 'active', que agrega `transition: transform` y anima
//    ambos slides a su posición final (el saliente termina fuera de
//    pantalla, el entrante llega a 0%) — sin este doble rAF el navegador
//    podría fusionar ambos cambios de estilo y saltar directo al final.
// 3) Al cabo de SLIDE_MS (sincronizado con la duración de la transición
//    CSS), se fija `index` en pendingIndex y se limpia la transición: queda
//    un solo slide, ya en 0%, sin transición — el viejo se desmonta ahí. No
//    hay fondo vacío entre medio porque el contenedor siempre tiene bg-black
//    y ambos slides cubren el 100% del alto/ancho durante todo el proceso.
export default function CampaignHeroCarousel({ media, title, subtitle }: CampaignHeroCarouselProps) {
  const primaryIndex = media.findIndex((item) => item.is_primary)
  const [index, setIndex] = useState(primaryIndex === -1 ? 0 : primaryIndex)
  const [transition, setTransition] = useState<SlideTransition | null>(null)
  const transitioningRef = useRef(false)
  const indexRef = useRef(index)

  useEffect(() => {
    indexRef.current = index
  }, [index])

  function transitionTo(direction: Direction) {
    if (transitioningRef.current) return
    transitioningRef.current = true

    const current = indexRef.current
    const pendingIndex = direction === 1
      ? (current + 1) % media.length
      : (current - 1 + media.length) % media.length

    setTransition({ pendingIndex, direction, phase: 'start' })

    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        setTransition((state) => (state ? { ...state, phase: 'active' } : state))
      })
    })

    window.setTimeout(() => {
      setIndex(pendingIndex)
      setTransition(null)
      transitioningRef.current = false
    }, SLIDE_MS)
  }

  useEffect(() => {
    const intervalId = setInterval(() => {
      transitionTo(1)
    }, AUTOPLAY_INTERVAL_MS)
    return () => clearInterval(intervalId)
  }, [index, media.length])

  function goNext() {
    transitionTo(1)
  }

  function goPrev() {
    transitionTo(-1)
  }

  const current = media[index]
  const pending = transition ? media[transition.pendingIndex] : null

  // direction 1 (siguiente): el entrante arranca a la derecha (100%) y
  // llega a 0%; el saliente va de 0% a la izquierda (-100%).
  // direction -1 (anterior): el entrante arranca a la izquierda (-100%) y
  // llega a 0%; el saliente va de 0% a la derecha (100%).
  const isActive = transition?.phase === 'active'
  const outgoingX = isActive ? (transition!.direction === 1 ? '-100%' : '100%') : '0%'
  const incomingStartX = transition?.direction === 1 ? '100%' : '-100%'
  const incomingX = isActive ? '0%' : incomingStartX
  const slideTransitionStyle = isActive ? `transform ${SLIDE_MS}ms ease-in-out` : 'none'

  return (
    <div className="group relative h-[70vh] sm:h-[80vh] lg:h-[90vh] w-full overflow-hidden bg-black">
      <Link href={SALE_HREF} aria-label="Ver Sale" className="absolute inset-0 z-0 block">
        <div
          className="absolute inset-0"
          style={{ transform: `translateX(${outgoingX})`, transition: slideTransitionStyle }}
        >
          <CampaignHeroMedia key={current.id} media={current} />
        </div>

        {pending && (
          <div
            className="absolute inset-0"
            style={{ transform: `translateX(${incomingX})`, transition: slideTransitionStyle }}
          >
            <CampaignHeroMedia key={pending.id} media={pending} />
          </div>
        )}

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

        <CampaignHeroOverlayText title={title} subtitle={subtitle} />
      </Link>

      <button
        type="button"
        onClick={goPrev}
        aria-label="Hero anterior"
        className="absolute left-3 sm:left-6 top-1/2 -translate-y-1/2 z-10 bg-white/20 hover:bg-white/40 text-white rounded-full p-2 transition"
      >
        <ChevronLeft size={24} />
      </button>
      <button
        type="button"
        onClick={goNext}
        aria-label="Hero siguiente"
        className="absolute right-3 sm:right-6 top-1/2 -translate-y-1/2 z-10 bg-white/20 hover:bg-white/40 text-white rounded-full p-2 transition"
      >
        <ChevronRight size={24} />
      </button>
    </div>
  )
}
