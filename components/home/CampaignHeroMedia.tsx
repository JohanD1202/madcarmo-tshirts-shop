import Image from 'next/image'
import type { CampaignHeroMedia as CampaignHeroMediaType } from '@/types/database'

// Un solo elemento del Hero de campaña, a pantalla completa — usado tanto
// por el Hero de campaña de 1 solo elemento (HeroSection.tsx) como por cada
// slide del carrusel (CampaignHeroCarousel.tsx), para no duplicar la rama
// imagen/video en los dos sitios. El padre debe ser `relative overflow-hidden`
// (mismo contrato que el Hero estático actual).
export default function CampaignHeroMedia({ media }: { media: CampaignHeroMediaType }) {
  if (media.media_type === 'video') {
    return (
      <video
        className="absolute inset-0 h-full w-full object-cover"
        src={media.url}
        autoPlay
        muted
        loop
        playsInline
        preload="auto"
        disablePictureInPicture
        disableRemotePlayback
        aria-hidden="true"
      />
    )
  }

  return <Image src={media.url} alt="" fill className="object-cover" priority />
}
