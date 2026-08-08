import Link from 'next/link'
import type { CampaignHeroMedia as CampaignHeroMediaType } from '@/types/database'
import CampaignHeroMedia from './CampaignHeroMedia'
import CampaignHeroCarousel from './CampaignHeroCarousel'

// Colección destacada del Hero por defecto: campaña "Urban Summer"
// (categoría Urban + etiqueta Summer). Se usa siempre que la campaña activa
// no tenga Heroes propios configurados (incluye "no hay campaña activa") —
// compatibilidad total con el comportamiento anterior a esta funcionalidad.
const HERO_HREF = '/hombre?categoria=urban&tag=summer'

type HeroSectionProps = {
  heroMedia: CampaignHeroMediaType[]
  heroTitle: string | null
  heroSubtitle: string | null
}

export default function HeroSection({ heroMedia, heroTitle, heroSubtitle }: HeroSectionProps) {
  if (heroMedia.length === 0) {
    return (
      <Link
        href={HERO_HREF}
        aria-label="Ver colección Urban Summer"
        className="group relative block h-[70vh] sm:h-[80vh] lg:h-[90vh] w-full overflow-hidden bg-black cursor-pointer"
      >
        <video
          className="absolute inset-0 h-full w-full object-cover"
          src="/videos/hero.mp4"
          poster="/images/banner4.png"
          autoPlay
          muted
          loop
          playsInline
          preload="auto"
          disablePictureInPicture
          disableRemotePlayback
          aria-hidden="true"
        />

        {/* Overlay oscuro: más fuerte abajo (donde va el texto), casi
            transparente arriba, para no lavar el video pero garantizar
            contraste con el texto en cualquier composición. */}
        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

        <div className="absolute inset-0 flex items-end">
          <div className="w-full max-w-7xl mx-auto px-6 sm:px-10 pb-12 sm:pb-16 lg:pb-20">
            <div className="flex flex-col gap-2 max-w-sm sm:max-w-md">
              <span className="text-xs sm:text-sm uppercase tracking-[0.35em] text-white/80">
                Nueva Colección
              </span>
              <span className="text-4xl sm:text-6xl lg:text-7xl font-semibold uppercase tracking-tight text-white leading-none">
                Summer
              </span>
              <span className="mt-3 inline-flex items-center gap-2 text-sm sm:text-base text-white/90 underline underline-offset-4 group-hover:text-white transition">
                Descubre Urban Summer
              </span>
            </div>
          </div>
        </div>
      </Link>
    )
  }

  if (heroMedia.length === 1) {
    return (
      <div className="relative h-[70vh] sm:h-[80vh] lg:h-[90vh] w-full overflow-hidden bg-black">
        <CampaignHeroMedia media={heroMedia[0]} />

        <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/10 to-transparent" />

        {(heroTitle || heroSubtitle) && (
          <div className="absolute inset-0 flex items-end">
            <div className="w-full max-w-7xl mx-auto px-6 sm:px-10 pb-12 sm:pb-16 lg:pb-20">
              <div className="flex flex-col gap-2 max-w-sm sm:max-w-md">
                {heroTitle && (
                  <span className="text-4xl sm:text-6xl lg:text-7xl font-semibold uppercase tracking-tight text-white leading-none">
                    {heroTitle}
                  </span>
                )}
                {heroSubtitle && (
                  <span className="mt-1 text-sm sm:text-base text-white/90">{heroSubtitle}</span>
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    )
  }

  return <CampaignHeroCarousel media={heroMedia} title={heroTitle} subtitle={heroSubtitle} />
}
