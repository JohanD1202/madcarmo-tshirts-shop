'use client'

import { X } from 'lucide-react'

type ImageLightboxProps = {
  src: string | null
  alt?: string
  onClose: () => void
}

// Vista ampliada compartida por la imagen principal y las adicionales del
// formulario de camisetas. La X reutiliza exactamente el mismo estilo que ya
// usan los botones "quitar" en miniatura (bg-black text-white rounded-full
// p-1, X size 12) para que se sienta como la misma pieza ampliada, no un
// componente distinto. Cierra al click en la X o fuera de la imagen (overlay).
export default function ImageLightbox({ src, alt = 'Vista previa', onClose }: ImageLightboxProps) {
  if (!src) return null

  return (
    <div
      role="dialog"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4"
      onClick={onClose}
    >
      <div className="relative max-w-3xl max-h-[85vh]" onClick={(e) => e.stopPropagation()}>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={alt} className="max-w-full max-h-[85vh] object-contain rounded-xl" />
        <button
          type="button"
          onClick={onClose}
          aria-label="Cerrar"
          className="absolute -top-2 -right-2 bg-black text-white rounded-full p-1"
        >
          <X size={12} />
        </button>
      </div>
    </div>
  )
}
