'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { CampaignHeroMedia as CampaignHeroMediaType } from '@/types/database'
import CampaignHeroMedia from './CampaignHeroMedia'
import CampaignHeroOverlayText from './CampaignHeroOverlayText'

const AUTOPLAY_INTERVAL_MS = 6000
// Duración del fade-out/fade-in — ni tan rápido que se sienta brusco, ni
// tan lento que estorbe el ritmo del carrusel (recomendación: 400-600ms
// para un Hero de tienda).
const FADE_MS = 500

type CampaignHeroCarouselProps = {
  media: CampaignHeroMediaType[]
  title: string | null
  subtitle: string | null
}

// Carrusel del Hero de campaña, solo para 2-5 elementos (1 elemento se
// muestra sin carrusel, ver HeroSection.tsx). Monta únicamente el slide
// activo en el DOM — evita que varios <video> se reproduzcan en paralelo y
// no necesita pausar manualmente los inactivos (ver requisito de video). El
// autoplay se reinicia en cada cambio de `index` (manual o automático), así
// que navegar a mano no hace que el siguiente auto-avance llegue "de
// sorpresa" antes de tiempo.
//
// Transición: en vez de cambiar `index` directamente, todo pasa por
// transitionTo(), que primero baja la opacidad del slide actual a 0
// (fade-out), y solo cuando termina esa animación cambia `index` (desmonta
// el slide viejo, monta el nuevo ya en opacidad 0) y la sube de nuevo a 1
// (fade-in) — el fondo negro del contenedor cubre el instante intermedio
// entre ambos, así que nunca se ve un flash de fondo vacío. El doble
// requestAnimationFrame fuerza un pintado con opacidad 0 antes de animar a
// 1, para que la transición CSS se dispare de forma confiable.
export default function CampaignHeroCarousel({ media, title, subtitle }: CampaignHeroCarouselProps) {
  const primaryIndex = media.findIndex((item) => item.is_primary)
  const [index, setIndex] = useState(primaryIndex === -1 ? 0 : primaryIndex)
  const [visible, setVisible] = useState(true)
  const transitioningRef = useRef(false)

  function transitionTo(nextIndexFn: (current: number) => number) {
    if (transitioningRef.current) return
    transitioningRef.current = true
    setVisible(false)

    window.setTimeout(() => {
      setIndex(nextIndexFn)
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          setVisible(true)
          transitioningRef.current = false
        })
      })
    }, FADE_MS)
  }

  useEffect(() => {
    const intervalId = setInterval(() => {
      transitionTo((current) => (current + 1) % media.length)
    }, AUTOPLAY_INTERVAL_MS)
    return () => clearInterval(intervalId)
  }, [index, media.length])

  function goNext() {
    transitionTo((current) => (current + 1) % media.length)
  }

  function goPrev() {
    transitionTo((current) => (current - 1 + media.length) % media.length)
  }

  const current = media[index]

  return (
    <div className="group relative h-[70vh] sm:h-[80vh] lg:h-[90vh] w-full overflow-hidden bg-black">
      <div className={`absolute inset-0 transition-opacity ease-in-out ${visible ? 'opacity-100' : 'opacity-0'}`} style={{ transitionDuration: `${FADE_MS}ms` }}>
        <CampaignHeroMedia key={current.id} media={current} />
      </div>

      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

      <CampaignHeroOverlayText title={title} subtitle={subtitle} />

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
