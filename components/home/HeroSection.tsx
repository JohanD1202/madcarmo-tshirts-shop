import Link from 'next/link'

// Colección destacada del Hero: campaña "Urban Summer" (categoría Urban +
// etiqueta Summer), confirmada como destino único de todo el Hero.
const HERO_HREF = '/hombre?categoria=urban&tag=summer'

export default function HeroSection() {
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
