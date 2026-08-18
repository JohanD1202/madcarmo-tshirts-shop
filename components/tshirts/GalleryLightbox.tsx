'use client'

import { useEffect, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight, X } from 'lucide-react'
import type { TshirtImage } from '@/types/database'

type GalleryLightboxProps = {
  open: boolean
  images: TshirtImage[]
  activeIndex: number
  name: string
  onIndexChange: (index: number) => void
  onClose: () => void
}

// Cuánto "acerca" el click de zoom — background-size en % sobre el
// contenedor (ver comentario más abajo sobre por qué background-image en
// vez de <Image>).
const ZOOM_SIZE_PERCENT = 220

// Vista de galería a pantalla completa, compartida por el detalle de
// Camisetas/Gorras/Combos (los tres pasan por ProductGallery.tsx, que es
// quien monta este componente) — no existía zoom/navegación ampliada en la
// tienda antes de esto. Distinto de components/ui/ImageLightbox.tsx (ese es
// exclusivo del panel Admin: gestión de imágenes, sin zoom ni flechas), no
// se reutiliza porque resuelve un problema distinto.
//
// El "magnifier" (cursor como lupa) se implementa con la MISMA imagen como
// background-image de un div del tamaño del viewport de la galería:
// mientras no está en zoom, background-size:contain reproduce exactamente
// el mismo encuadre que un <img>/object-contain dentro de ese mismo
// contenedor fijo — así el toggle a zoom no re-dimensiona el contenedor
// (solo el contenido adentro "crece"), y background-position en % puede
// calcularse directo desde la posición del cursor dentro del contenedor sin
// tener que descontar barras de letterbox.
export default function GalleryLightbox({ open, images, activeIndex, name, onIndexChange, onClose }: GalleryLightboxProps) {
  const [zoomed, setZoomed] = useState(false)
  const [bgPosition, setBgPosition] = useState('50% 50%')
  const containerRef = useRef<HTMLDivElement>(null)

  const hasMultiple = images.length > 1

  // Cambiar de imagen (desde acá o desde la vista normal, ver
  // ProductGallery.tsx) resetea el zoom — evita quedar "pegado" mirando una
  // esquina ampliada de una foto distinta a la que se acaba de mostrar.
  // Ajuste de estado durante el render (no en un useEffect): patrón oficial
  // de React para "resetear estado cuando cambia una prop" sin el render en
  // cascada extra que produciría un setState síncrono dentro de un efecto.
  const resetKey = `${open}-${activeIndex}`
  const [lastResetKey, setLastResetKey] = useState(resetKey)
  if (resetKey !== lastResetKey) {
    setLastResetKey(resetKey)
    setZoomed(false)
  }

  useEffect(() => {
    if (!open) return

    document.body.style.overflow = 'hidden'

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose()
      else if (hasMultiple && e.key === 'ArrowLeft') onIndexChange((activeIndex - 1 + images.length) % images.length)
      else if (hasMultiple && e.key === 'ArrowRight') onIndexChange((activeIndex + 1) % images.length)
    }

    document.addEventListener('keydown', handleKeyDown)
    return () => {
      document.body.style.overflow = ''
      document.removeEventListener('keydown', handleKeyDown)
    }
  }, [open, activeIndex, images.length, hasMultiple, onIndexChange, onClose])

  if (!open) return null

  function goPrev() {
    onIndexChange((activeIndex - 1 + images.length) % images.length)
  }

  function goNext() {
    onIndexChange((activeIndex + 1) % images.length)
  }

  function updatePosition(e: React.MouseEvent) {
    const rect = containerRef.current?.getBoundingClientRect()
    if (!rect) return
    const x = ((e.clientX - rect.left) / rect.width) * 100
    const y = ((e.clientY - rect.top) / rect.height) * 100
    setBgPosition(`${Math.min(Math.max(x, 0), 100)}% ${Math.min(Math.max(y, 0), 100)}%`)
  }

  function handleImageClick(e: React.MouseEvent) {
    if (!zoomed) updatePosition(e)
    setZoomed((z) => !z)
  }

  function handleMouseMove(e: React.MouseEvent) {
    if (zoomed) updatePosition(e)
  }

  const current = images[activeIndex]

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={`Galería de ${name}`}
      className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <button
        type="button"
        onClick={onClose}
        aria-label="Cerrar"
        className="absolute top-4 right-4 z-20 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
      >
        <X size={20} />
      </button>

      {hasMultiple && (
        <>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              goPrev()
            }}
            aria-label="Imagen anterior"
            className="absolute left-3 md:left-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 md:w-12 md:h-12 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
          >
            <ChevronLeft size={24} />
          </button>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              goNext()
            }}
            aria-label="Imagen siguiente"
            className="absolute right-3 md:right-6 top-1/2 -translate-y-1/2 z-20 w-11 h-11 md:w-12 md:h-12 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center transition"
          >
            <ChevronRight size={24} />
          </button>
        </>
      )}

      <div
        ref={containerRef}
        role="img"
        aria-label={`${name} — imagen ${activeIndex + 1} de ${images.length}`}
        onClick={(e) => {
          e.stopPropagation()
          handleImageClick(e)
        }}
        onMouseMove={handleMouseMove}
        onMouseLeave={() => setZoomed(false)}
        className={`relative w-full h-full max-w-5xl ${zoomed ? 'cursor-zoom-out' : 'cursor-zoom-in'}`}
        style={{
          backgroundImage: `url(${current.url})`,
          backgroundRepeat: 'no-repeat',
          backgroundPosition: zoomed ? bgPosition : 'center',
          backgroundSize: zoomed ? `${ZOOM_SIZE_PERCENT}%` : 'contain',
          transition: 'background-size 200ms ease-out',
        }}
      />
    </div>
  )
}
