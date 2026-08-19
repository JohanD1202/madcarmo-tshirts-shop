'use client'

import { useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { TshirtImage } from '@/types/database'
import GalleryLightbox from './GalleryLightbox'

type ProductGalleryProps = {
  images: TshirtImage[]
  name: string
}

const FALLBACK_IMAGE: TshirtImage = { id: 'fallback', tshirt_id: '', url: '/images/placeholder-product.png', sequence: 0 }

// Componente único de galería compartido por las 3 fichas de producto
// (Camisetas: app/producto/[slug], Gorras: app/gorras/[slug], Combos:
// app/combos/[slug]) — es agnóstico de a qué tabla de producto pertenecen
// las imágenes (ver comentario en esas 3 páginas), así que mejorar acá una
// sola vez alcanza para los tres sin implementaciones paralelas.
export default function ProductGallery({ images, name }: ProductGalleryProps) {
  const uniqueImages = Array.from(
    new Map(images.map((image) => [image.url, image])).values()
  )

  const gallery = uniqueImages.length > 0
    ? uniqueImages.sort((a, b) => a.sequence - b.sequence)
    : [FALLBACK_IMAGE]

  const [activeIndex, setActiveIndex] = useState(0)
  const [lightboxOpen, setLightboxOpen] = useState(false)

  const hasMultiple = gallery.length > 1

  function goPrev() {
    setActiveIndex((i) => (i - 1 + gallery.length) % gallery.length)
  }

  function goNext() {
    setActiveIndex((i) => (i + 1) % gallery.length)
  }

  return (
    <div>
      <div className="relative w-full h-[380px] md:h-[500px] rounded-2xl overflow-hidden bg-gray-100 dark:bg-gray-800">
        {/* Imagen principal: click abre la galería a pantalla completa con
            zoom (ver GalleryLightbox.tsx). Es un <div> clickeable (no
            <button>) porque las flechas de acá abajo también son botones y
            deben quedar como hermanas, no anidadas dentro de otro botón. */}
        <div
          role="button"
          tabIndex={0}
          aria-label={`Ver ${name} en pantalla completa`}
          onClick={() => setLightboxOpen(true)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setLightboxOpen(true)
            }
          }}
          className="absolute inset-0 cursor-zoom-in"
        >
          <Image
            src={gallery[activeIndex].url}
            alt={name}
            fill
            preload
            sizes="(max-width: 768px) 100vw, 50vw"
            quality={90}
            className="object-cover"
          />
        </div>

        {/* Flechas siempre visibles (no solo al hover) — navegación circular
            sobre `gallery`, mismo criterio que las de GalleryLightbox. */}
        {hasMultiple && (
          <>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                goPrev()
              }}
              aria-label="Imagen anterior"
              className="absolute left-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/80 dark:bg-gray-900/80 text-black dark:text-gray-100 flex items-center justify-center shadow hover:bg-white dark:hover:bg-gray-900 transition"
            >
              <ChevronLeft size={20} />
            </button>
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation()
                goNext()
              }}
              aria-label="Imagen siguiente"
              className="absolute right-3 top-1/2 -translate-y-1/2 z-10 w-10 h-10 rounded-full bg-white/80 dark:bg-gray-900/80 text-black dark:text-gray-100 flex items-center justify-center shadow hover:bg-white dark:hover:bg-gray-900 transition"
            >
              <ChevronRight size={20} />
            </button>
          </>
        )}
      </div>

      {hasMultiple && (
        <div className="flex gap-3 mt-4 overflow-x-auto">
          {gallery.map((image, index) => (
            <button
              key={`${image.sequence}-${index}`}
              onClick={() => setActiveIndex(index)}
              className={`
                relative w-20 h-20 shrink-0 rounded-xl overflow-hidden border-2 transition
                ${index === activeIndex ? 'border-black dark:border-gray-100' : 'border-transparent'}
              `}
            >
              <Image
                src={image.url}
                alt={`${name} ${index + 1}`}
                fill
                sizes="80px"
                className="object-cover"
              />
            </button>
          ))}
        </div>
      )}

      <GalleryLightbox
        open={lightboxOpen}
        images={gallery}
        activeIndex={activeIndex}
        name={name}
        onIndexChange={setActiveIndex}
        onClose={() => setLightboxOpen(false)}
      />
    </div>
  )
}
