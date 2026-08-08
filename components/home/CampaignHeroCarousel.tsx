'use client'

import { useEffect, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { CampaignHeroMedia as CampaignHeroMediaType } from '@/types/database'
import CampaignHeroMedia from './CampaignHeroMedia'

const AUTOPLAY_INTERVAL_MS = 6000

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
export default function CampaignHeroCarousel({ media, title, subtitle }: CampaignHeroCarouselProps) {
  const primaryIndex = media.findIndex((item) => item.is_primary)
  const [index, setIndex] = useState(primaryIndex === -1 ? 0 : primaryIndex)

  useEffect(() => {
    const intervalId = setInterval(() => {
      setIndex((current) => (current + 1) % media.length)
    }, AUTOPLAY_INTERVAL_MS)
    return () => clearInterval(intervalId)
  }, [index, media.length])

  function goNext() {
    setIndex((current) => (current + 1) % media.length)
  }

  function goPrev() {
    setIndex((current) => (current - 1 + media.length) % media.length)
  }

  const current = media[index]

  return (
    <div className="group relative h-[70vh] sm:h-[80vh] lg:h-[90vh] w-full overflow-hidden bg-black">
      <CampaignHeroMedia key={current.id} media={current} />

      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

      {(title || subtitle) && (
        <div className="absolute inset-0 flex items-end pointer-events-none">
          <div className="w-full max-w-7xl mx-auto px-6 sm:px-10 pb-12 sm:pb-16 lg:pb-20">
            <div className="flex flex-col gap-2 max-w-sm sm:max-w-md">
              {title && (
                <span className="text-4xl sm:text-6xl lg:text-7xl font-semibold uppercase tracking-tight text-white leading-none">
                  {title}
                </span>
              )}
              {subtitle && (
                <span className="mt-1 text-sm sm:text-base text-white/90">{subtitle}</span>
              )}
            </div>
          </div>
        </div>
      )}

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
