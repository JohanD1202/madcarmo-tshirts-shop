'use client'

import { useEffect, useMemo, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Promotion, Tshirt, VariantAvailability } from '@/types/database'
import ProductCard from '@/components/ui/ProductCard'

const AUTOPLAY_INTERVAL_MS = 10000
const PAGE_SIZE = 4

type RecommendedProductsCarouselProps = {
  products: Tshirt[]
  promotionsByProduct: Map<string, Promotion[]>
  availabilityByVariantId: Map<string, VariantAvailability>
}

function chunk<T>(items: T[], size: number): T[][] {
  const pages: T[][] = []
  for (let i = 0; i < items.length; i += size) pages.push(items.slice(i, i + size))
  return pages
}

// Carrusel de "Productos recomendados" del detalle de camiseta (ver
// app/producto/[slug]/page.tsx) — reutiliza ProductCard tal cual (mismo
// diseño/lógica de agregar al carrito que el resto del catálogo, ver
// components/storefront/ProductGrid.tsx), sin duplicarlo. No existía un
// carrusel genérico reutilizable en el proyecto (CampaignHeroCarousel es
// específico del hero de una sola imagen a la vez, ver ese componente) —
// este es nuevo, construido con transform + flex, mismo patrón de
// transición que ese.
//
// "Tandas de 4" (ver requisito): los productos se agrupan de a 4 por
// página de carrusel, avanzando de tanda en tanda con las flechas o el
// autoplay — cuántas de esas 4 se ven por fila dentro de la tanda se
// adapta con el mismo patrón responsive de ProductGrid (1 col mobile, 2
// col tablet, 4 col desktop), vía flex-wrap + ancho fraccionario en vez de
// grid, así una tanda con menos de 4 productos (la última) no deja
// columnas vacías (ver requisito "sin dejar espacios extraños") —
// simplemente se centra.
export default function RecommendedProductsCarousel({
  products,
  promotionsByProduct,
  availabilityByVariantId,
}: RecommendedProductsCarouselProps) {
  const pages = useMemo(() => chunk(products, PAGE_SIZE), [products])
  const pageCount = pages.length

  const [index, setIndex] = useState(0)
  // Pausa el autoplay mientras el usuario interactúa con el carrusel (hover
  // con mouse, o foco por teclado en alguna de las flechas) — evita que la
  // vista salte sola mientras alguien está mirando/navegando activamente.
  const [paused, setPaused] = useState(false)

  useEffect(() => {
    if (pageCount <= 1 || paused) return
    const id = setInterval(() => {
      setIndex((current) => (current + 1) % pageCount)
    }, AUTOPLAY_INTERVAL_MS)
    return () => clearInterval(id)
  }, [pageCount, paused])

  if (products.length === 0) return null

  function goTo(next: number) {
    setIndex(((next % pageCount) + pageCount) % pageCount)
  }

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      <div className="overflow-hidden">
        <div
          className="flex transition-transform duration-500 ease-out"
          style={{ transform: `translateX(-${index * 100}%)` }}
        >
          {pages.map((page, pageIndex) => (
            <div key={pageIndex} className="w-full shrink-0">
              <div className="flex flex-wrap justify-center gap-8 px-1">
                {page.map((product, productIndex) => (
                  <div key={product.id} className="w-full sm:w-[calc(50%-1rem)] lg:w-[calc(25%-1.5rem)]">
                    <ProductCard
                      id={product.id}
                      slug={product.slug}
                      name={product.name}
                      reference={product.reference}
                      image={product.image[0]?.url ?? '/images/placeholder-product.png'}
                      secondaryImage={product.image[1]?.url ?? product.image[0]?.url ?? '/images/placeholder-product.png'}
                      price={product.price}
                      variants={product.tshirt_variants ?? []}
                      promotions={promotionsByProduct.get(product.id) ?? []}
                      preload={pageIndex === 0 && productIndex < PAGE_SIZE}
                      availabilityByVariantId={availabilityByVariantId}
                    />
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>

      {pageCount > 1 && (
        <>
          <button
            type="button"
            onClick={() => goTo(index - 1)}
            aria-label="Productos recomendados anteriores"
            className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-black shadow-md transition hover:bg-gray-100 dark:border-white/10 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            onClick={() => goTo(index + 1)}
            aria-label="Siguientes productos recomendados"
            className="absolute right-0 top-1/2 -translate-y-1/2 translate-x-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-black shadow-md transition hover:bg-gray-100 dark:border-white/10 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800"
          >
            <ChevronRight size={20} />
          </button>
        </>
      )}
    </div>
  )
}
