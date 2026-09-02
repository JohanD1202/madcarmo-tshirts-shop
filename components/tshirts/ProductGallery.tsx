'use client'

import { useRef, useState } from 'react'
import Image from 'next/image'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { TshirtImage } from '@/types/database'
import GalleryLightbox from './GalleryLightbox'

type ProductGalleryProps = {
  images: TshirtImage[]
  name: string
}

const FALLBACK_IMAGE: TshirtImage = { id: 'fallback', tshirt_id: '', url: '/images/placeholder-product.png', sequence: 0 }

// Fracción del ancho del visor que hay que arrastrar para pasar de imagen
// (umbral del swipe). Por debajo de esto la imagen vuelve a su sitio, así
// un toque o un micro-desplazamiento nunca cambia de foto.
const SWIPE_COMMIT_RATIO = 0.18
// Píxeles de movimiento antes de decidir si el gesto es horizontal (swipe
// de galería) o vertical (scroll de la página). Mientras no se decide, no
// se mueve nada — el scroll vertical del dispositivo sigue funcionando.
const DIRECTION_LOCK_PX = 12

// Componente único de galería compartido por las 3 fichas de producto
// (Camisetas: app/producto/[slug], Gorras: app/gorras/[slug], Combos:
// app/combos/[slug]) — es agnóstico de a qué tabla de producto pertenecen
// las imágenes (ver comentario en esas 3 páginas), así que mejorar acá una
// sola vez alcanza para los tres sin implementaciones paralelas.
//
// Móvil (`md:hidden`): carrusel a pantalla completa (sin miniaturas), con
// navegación por swipe horizontal, punticos indicadores y SIN bucle (al
// llegar al final no vuelve al principio, y viceversa). Escritorio/tablet
// (`hidden md:block`): imagen única + flechas + tira de miniaturas, sin
// cambios respecto a la versión anterior.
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

  // Flechas de escritorio + lightbox: navegación circular, mismo criterio
  // de siempre.
  function goPrev() {
    setActiveIndex((i) => (i - 1 + gallery.length) % gallery.length)
  }

  function goNext() {
    setActiveIndex((i) => (i + 1) % gallery.length)
  }

  // ---- Swipe táctil (solo móvil) — NO circular ----
  const viewportRef = useRef<HTMLDivElement>(null)
  const startX = useRef(0)
  const startY = useRef(0)
  const axis = useRef<'h' | 'v' | null>(null)
  // true si el último gesto terminó siendo un arrastre horizontal — evita
  // que el `click` sintético que dispara el navegador tras el swipe abra el
  // lightbox.
  const swiped = useRef(false)
  // Valor de arrastre "de verdad" — se lee en touchend sin depender de que
  // el re-render por el último setDrag ya haya cerrado el ciclo.
  const dragRef = useRef(0)
  const [drag, setDrag] = useState(0)
  const [dragging, setDragging] = useState(false)

  function handleTouchStart(e: React.TouchEvent) {
    startX.current = e.touches[0].clientX
    startY.current = e.touches[0].clientY
    axis.current = null
    swiped.current = false
    dragRef.current = 0
    setDragging(true)
  }

  function handleTouchMove(e: React.TouchEvent) {
    const dx = e.touches[0].clientX - startX.current
    const dy = e.touches[0].clientY - startY.current

    if (axis.current === null && (Math.abs(dx) > DIRECTION_LOCK_PX || Math.abs(dy) > DIRECTION_LOCK_PX)) {
      axis.current = Math.abs(dx) > Math.abs(dy) ? 'h' : 'v'
    }
    if (axis.current !== 'h') return

    // Resistencia en los extremos (no es circular): al arrastrar más allá
    // de la primera o la última imagen el track cede solo un tercio.
    const atStart = activeIndex === 0 && dx > 0
    const atEnd = activeIndex === gallery.length - 1 && dx < 0
    const next = atStart || atEnd ? dx / 3 : dx
    dragRef.current = next
    setDrag(next)
  }

  function handleTouchEnd() {
    setDragging(false)

    if (axis.current === 'h') {
      const offset = dragRef.current
      const width = viewportRef.current?.clientWidth ?? 1
      const ratio = offset / width
      if (ratio <= -SWIPE_COMMIT_RATIO && activeIndex < gallery.length - 1) {
        setActiveIndex(activeIndex + 1)
      } else if (ratio >= SWIPE_COMMIT_RATIO && activeIndex > 0) {
        setActiveIndex(activeIndex - 1)
      }
      if (Math.abs(offset) > DIRECTION_LOCK_PX) swiped.current = true
    }

    dragRef.current = 0
    setDrag(0)
    axis.current = null
  }

  return (
    <div>
      {/* ---------- MÓVIL: carrusel a pantalla completa, sin miniaturas ---------- */}
      <div className="md:hidden -mx-4">
        <div
          ref={viewportRef}
          role="button"
          tabIndex={0}
          aria-label={`Ver ${name} en pantalla completa`}
          onClick={() => {
            if (!swiped.current) setLightboxOpen(true)
          }}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              setLightboxOpen(true)
            }
          }}
          onTouchStart={handleTouchStart}
          onTouchMove={handleTouchMove}
          onTouchEnd={handleTouchEnd}
          className="relative w-full aspect-[4/5] overflow-hidden bg-gray-100 dark:bg-gray-800"
          style={{ touchAction: 'pan-y' }}
        >
          <div
            className="flex h-full w-full"
            style={{
              transform: `translateX(calc(-${activeIndex * 100}% + ${drag}px))`,
              transition: dragging ? 'none' : 'transform 320ms cubic-bezier(0.22, 1, 0.36, 1)',
            }}
          >
            {gallery.map((image, index) => (
              <div key={`m-${image.sequence}-${index}`} className="relative h-full w-full shrink-0">
                <Image
                  src={image.url}
                  alt={`${name} ${index + 1}`}
                  fill
                  preload={index === 0}
                  sizes="100vw"
                  quality={90}
                  className="object-cover"
                />
              </div>
            ))}
          </div>

          {hasMultiple && (
            <div className="pointer-events-none absolute inset-x-0 bottom-3 flex items-center justify-center gap-1.5">
              {gallery.map((_, index) => (
                <span
                  key={index}
                  className={`h-1.5 rounded-full ring-1 ring-black/10 shadow transition-all duration-200 ${
                    index === activeIndex ? 'w-4 bg-white' : 'w-1.5 bg-white/60'
                  }`}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {/* ---------- ESCRITORIO / TABLET: imagen única + flechas + miniaturas ---------- */}
      <div className="hidden md:block">
        <div className="relative w-full h-[500px] rounded-2xl overflow-hidden bg-gray-100 dark:bg-gray-800">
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
      </div>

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
