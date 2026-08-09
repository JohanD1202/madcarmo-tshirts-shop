'use client'

import Image from 'next/image'
import { Star, Trash2, Video as VideoIcon } from 'lucide-react'

type CampaignHeroThumbnailProps = {
  mediaType: 'image' | 'video'
  url: string
  isPrimary: boolean
  busy?: boolean
  disabled?: boolean
  onSetPrimary: () => void
  onDelete: () => void
  onExpand: () => void
}

// Preview compartido por CampaignHeroMediaManager (edición, persistencia
// inmediata) y CampaignHeroDraftManager (creación, borrador local) — para
// que el layout (basura arriba-derecha, estrella abajo-derecha, click para
// ampliar) no diverja entre los dos. La basura usa el mismo estilo "badge
// inset" (top-1 right-1) que ya usa el ícono de video (top-1 left-1) y la
// estrella (bottom-1 right-1), en vez del estilo "flotante" (-top-2 -right-2)
// que en cajas de 96×96 se leía metido en el contenido del Hero.
export default function CampaignHeroThumbnail({
  mediaType,
  url,
  isPrimary,
  busy = false,
  disabled = false,
  onSetPrimary,
  onDelete,
  onExpand,
}: CampaignHeroThumbnailProps) {
  return (
    <div className="relative w-24 h-24 shrink-0 rounded-xl overflow-hidden bg-gray-100 dark:bg-gray-800">
      <button
        type="button"
        onClick={onExpand}
        aria-label="Ampliar"
        className="absolute inset-0 w-full h-full cursor-pointer"
      >
        {mediaType === 'image' ? (
          <Image src={url} alt="" fill className="object-cover" />
        ) : (
          <video src={url} muted playsInline preload="metadata" className="w-full h-full object-cover" />
        )}
      </button>

      {mediaType === 'video' && (
        <span className="absolute top-1 left-1 bg-black/70 text-white rounded-full p-1 pointer-events-none">
          <VideoIcon size={10} />
        </span>
      )}

      {busy && (
        <div className="absolute inset-0 bg-white/60 dark:bg-gray-900/60 text-black dark:text-gray-100 flex items-center justify-center text-[10px] pointer-events-none">
          Procesando...
        </div>
      )}

      <button
        type="button"
        disabled={disabled}
        onClick={onDelete}
        title="Eliminar"
        className="absolute top-1 right-1 bg-black/70 text-white rounded-full p-1 disabled:opacity-50"
      >
        <Trash2 size={12} />
      </button>

      <button
        type="button"
        disabled={disabled}
        onClick={onSetPrimary}
        title={isPrimary ? 'Hero principal' : 'Usar como Hero principal'}
        className="absolute bottom-1 right-1 bg-white/90 dark:bg-gray-900/90 rounded-full p-1 disabled:opacity-30 transition text-black dark:text-gray-100"
      >
        <Star size={14} fill={isPrimary ? 'currentColor' : 'none'} />
      </button>
    </div>
  )
}
