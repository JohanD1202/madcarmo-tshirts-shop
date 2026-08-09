type CampaignHeroOverlayTextProps = {
  title: string | null
  subtitle: string | null
}

// Bloque título+subtítulo del Hero de campaña — compartido por HeroSection
// (rama de 1 Hero) y CampaignHeroCarousel (2-5 Heroes) para que no diverja
// entre los dos. Subtítulo ≈ 50% del tamaño del título en cada breakpoint
// (36/60/72px título -> 18/30/36px subtítulo), sin uppercase/font-semibold
// para conservar la jerarquía visual (subtítulo sigue leyéndose secundario).
export default function CampaignHeroOverlayText({ title, subtitle }: CampaignHeroOverlayTextProps) {
  if (!title && !subtitle) return null

  return (
    <div className="absolute inset-0 flex items-end pointer-events-none">
      <div className="w-full max-w-7xl mx-auto px-6 sm:px-10 pb-12 sm:pb-16 lg:pb-20">
        <div className="flex flex-col gap-2 max-w-sm sm:max-w-md">
          {title && (
            <span className="text-4xl sm:text-6xl lg:text-7xl font-semibold uppercase tracking-tight text-white leading-none">
              {title}
            </span>
          )}
          {subtitle && (
            <span className="mt-1 text-lg sm:text-3xl lg:text-4xl text-white/90 leading-tight">
              {subtitle}
            </span>
          )}
        </div>
      </div>
    </div>
  )
}
