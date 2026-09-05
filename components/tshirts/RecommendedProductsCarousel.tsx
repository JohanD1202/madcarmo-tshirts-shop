'use client'

import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { ChevronLeft, ChevronRight } from 'lucide-react'
import type { Promotion, Tshirt, VariantAvailability } from '@/types/database'
import ProductCard from '@/components/ui/ProductCard'
import ProductListView from '@/components/analytics/ProductListView'
import { GA4_PRODUCT_LISTS, tshirtsToGa4ListItems } from '@/lib/analytics/ga4_product_list'

const AUTOPLAY_INTERVAL_MS = 10000
const PAGE_SIZE = 4
// Tiempo sin eventos `scroll` que se considera "el deslizamiento terminó de
// asentarse" — no hay forma confiable de saber la duración exacta de un
// scroll `behavior: 'smooth'` nativo (la decide el navegador/SO, a
// diferencia de una transición CSS con `duration` fija), así que se detecta
// por inactividad, igual que un debounce.
const SCROLL_SETTLE_MS = 150

type RecommendedProductsCarouselProps = {
  products: Tshirt[]
  promotionsByProduct: Map<string, Promotion[]>
  availabilityByVariantId: Map<string, VariantAvailability>
}

// Carrusel de "Productos recomendados" del detalle de camiseta (ver
// app/producto/[slug]/page.tsx) — reutiliza ProductCard tal cual (mismo
// diseño/tamaño/lógica de agregar al carrito que Home y el resto del
// catálogo, ver components/storefront/ProductGrid.tsx), sin duplicarlo ni
// achicarlo: cada card ocupa el mismo ancho fraccionario que en un grid de
// 1/2/4 columnas (mx-w-7xl, gap-8, igual que app/page.tsx).
//
// Desplazamiento físico real (ver requisito "no un simple reemplazo de
// contenido"): a diferencia de la versión anterior (que animaba un
// `transform` por TANDA completa, como si cada grupo de 4 fuera un bloque
// rígido), acá el track es scroll horizontal NATIVO de un único renglón de
// tarjetas individuales (`overflow-x-auto` + `scroll-snap`), igual
// principio físico que el ticker de AnnouncementBar.tsx (contenido que se
// desliza de verdad por la pantalla, nunca aparece/desaparece de golpe),
// pero con el mecanismo nativo del navegador en vez de paneles con
// @keyframes — ese mecanismo no generaliza bien a una tira de N tarjetas
// (fue pensado para un solo bloque de texto entrando/saliendo), mientras
// que scroll nativo sí: cada tarjeta se ve deslizar individualmente,
// continuo, sin saltos, con el bonus de swipe táctil gratis en móvil.
// `scrollBy({ left: track.clientWidth })` avanza "una tanda" sin necesitar
// saber cuántas tarjetas entran por fila en cada breakpoint (clientWidth ya
// mide exactamente eso, en píxeles reales, sin detectar el breakpoint por
// JS): en desktop clientWidth = 4 tarjetas + 3 gaps (mismo ancho por
// tarjeta que ProductGrid/Home); en mobile, 1 tarjeta.
//
// Loop sin salto visual: se clona PAGE_SIZE tarjetas del final al principio
// y PAGE_SIZE del principio al final. El scroll arranca ya posicionado
// sobre el primer producto real (saltándose los clones iniciales, sin
// animación). Al asentarse un scroll (ver SCROLL_SETTLE_MS) sobre la zona
// de algún clon, se "teletransporta" instantáneamente (scrollTo behavior:
// 'auto') a la posición real equivalente — invisible para quien mira,
// porque el clon muestra exactamente el mismo producto.
export default function RecommendedProductsCarousel({
  products,
  promotionsByProduct,
  availabilityByVariantId,
}: RecommendedProductsCarouselProps) {
  const loop = products.length > PAGE_SIZE

  // [clones del final][productos reales][clones del principio] — solo con
  // loop; sin loop no hay nada que recorrer (flechas/autoplay ocultos más
  // abajo) así que el track es directamente `products`.
  const extendedProducts = useMemo(() => {
    if (!loop) return products
    return [...products.slice(-PAGE_SIZE), ...products, ...products.slice(0, PAGE_SIZE)]
  }, [products, loop])

  const realStartIndex = loop ? PAGE_SIZE : 0
  const trailingCloneStartIndex = loop ? PAGE_SIZE + products.length : extendedProducts.length

  const trackRef = useRef<HTMLDivElement>(null)
  // Marcan, dentro del track ya renderizado, dónde empieza el primer
  // producto real y dónde empieza el bloque de clones del final — sus
  // `offsetLeft` son las posiciones de scroll exactas a las que hay que
  // "teletransportarse" (ver el efecto de snap más abajo).
  const realStartRef = useRef<HTMLDivElement>(null)
  const trailingCloneStartRef = useRef<HTMLDivElement>(null)
  // Pausa el autoplay mientras el usuario interactúa con el carrusel (hover
  // con mouse, o foco por teclado en alguna de las flechas).
  const [paused, setPaused] = useState(false)
  // Lectura de prefers-reduced-motion en un efecto (nunca durante el render
  // inicial): así el primer render del cliente coincide con el del
  // servidor (sin motion reducida) y no hay mismatch de hidratación —
  // mismo criterio que AnnouncementBar.tsx.
  const [reducedMotion, setReducedMotion] = useState(false)

  useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)')
    // queueMicrotask (no una llamada directa a setState en el cuerpo del
    // efecto): mismo criterio que useNewsletterCheckoutBenefit.ts, para no
    // disparar react-hooks/set-state-in-effect.
    queueMicrotask(() => setReducedMotion(query.matches))
    const handleChange = (event: MediaQueryListEvent) => setReducedMotion(event.matches)
    query.addEventListener('change', handleChange)
    return () => query.removeEventListener('change', handleChange)
  }, [])

  // Posiciona el scroll sobre el primer producto real ANTES del primer
  // paint (useLayoutEffect, no useEffect): quien mira nunca llega a ver los
  // clones iniciales, ni un salto posterior.
  useLayoutEffect(() => {
    if (!loop) return
    const track = trackRef.current
    const realStart = realStartRef.current
    if (!track || !realStart) return
    track.scrollLeft = realStart.offsetLeft
  }, [loop])

  // Detecta cuándo un scroll (manual, por flecha, o autoplay) terminó de
  // asentarse sobre la zona de un clon, y "teletransporta" sin animación a
  // la posición real equivalente (misma distancia relativa, desplazada por
  // el ancho total de los productos reales) — ver comentario del
  // componente. Un único listener persistente, no atado a ningún estado de
  // "índice actual" (acá no existe: la posición de scroll ES el estado).
  useEffect(() => {
    if (!loop) return
    const track = trackRef.current
    if (!track) return

    let settleTimeout: ReturnType<typeof setTimeout> | undefined

    function checkBoundary() {
      const realStart = realStartRef.current?.offsetLeft
      const trailingStart = trailingCloneStartRef.current?.offsetLeft
      if (realStart == null || trailingStart == null || !track) return

      const realWidth = trailingStart - realStart
      if (realWidth <= 0) return

      // Margen para el redondeo de píxeles del scroll-snap del navegador,
      // no para "detectar aproximadamente" — el snap ya deja scrollLeft
      // exactamente sobre el borde de alguna tarjeta.
      const EPSILON = 2
      const current = track.scrollLeft

      if (current < realStart - EPSILON) {
        track.scrollTo({ left: current + realWidth, behavior: 'auto' })
      } else if (current >= trailingStart - EPSILON) {
        track.scrollTo({ left: current - realWidth, behavior: 'auto' })
      }
    }

    function handleScroll() {
      if (settleTimeout) clearTimeout(settleTimeout)
      settleTimeout = setTimeout(checkBoundary, SCROLL_SETTLE_MS)
    }

    track.addEventListener('scroll', handleScroll, { passive: true })
    return () => {
      track.removeEventListener('scroll', handleScroll)
      if (settleTimeout) clearTimeout(settleTimeout)
    }
  }, [loop])

  // Avanza/retrocede "una tanda" (ver comentario del componente:
  // clientWidth ya representa cuántas tarjetas entran por fila en el
  // breakpoint actual). Mismo movimiento para flechas y autoplay — nunca
  // una animación distinta para cada uno.
  function scrollByTanda(direction: 1 | -1) {
    const track = trackRef.current
    if (!track) return
    track.scrollBy({ left: track.clientWidth * direction, behavior: reducedMotion ? 'auto' : 'smooth' })
  }

  // scrollByTanda no depende de nada que no esté ya cubierto por
  // loop/paused/reducedMotion (se recrea cada render, pero siempre lee
  // trackRef/reducedMotion frescos vía closure) — no hace falta agregarla
  // a las deps.
  useEffect(() => {
    if (!loop || paused) return
    const id = setInterval(() => scrollByTanda(1), AUTOPLAY_INTERVAL_MS)
    return () => clearInterval(id)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loop, paused, reducedMotion])

  if (products.length === 0) return null

  return (
    <div
      className="relative"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
      onFocus={() => setPaused(true)}
      onBlur={() => setPaused(false)}
    >
      {/* view_item_list — se usan los `products` reales, nunca los clones del
          loop de `extendedProducts`. ProductListView no renderiza nada. */}
      <ProductListView
        listId={GA4_PRODUCT_LISTS.recomendados.id}
        listName={GA4_PRODUCT_LISTS.recomendados.name}
        items={tshirtsToGa4ListItems(products, promotionsByProduct)}
      />
      <div
        ref={trackRef}
        className={`no-scrollbar flex gap-4 sm:gap-8 overflow-x-auto overflow-y-hidden snap-x snap-mandatory ${loop ? '' : 'justify-center'}`}
      >
        {extendedProducts.map((product, i) => (
          <div
            key={`slot-${i}`}
            ref={i === realStartIndex ? realStartRef : i === trailingCloneStartIndex ? trailingCloneStartRef : undefined}
            // Celular: 2 tarjetas por fila (antes 1). sm+/lg+ sin cambios.
            className="w-[calc(50%-0.5rem)] shrink-0 snap-start sm:w-[calc(50%-1rem)] lg:w-[calc(25%-1.5rem)]"
          >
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
              preload={i >= realStartIndex && i < realStartIndex + PAGE_SIZE}
              availabilityByVariantId={availabilityByVariantId}
            />
          </div>
        ))}
      </div>

      {loop && (
        <>
          <button
            type="button"
            onClick={() => scrollByTanda(-1)}
            aria-label="Productos recomendados anteriores"
            className="absolute left-0 top-1/2 -translate-y-1/2 -translate-x-1/2 z-10 flex h-10 w-10 items-center justify-center rounded-full border border-gray-200 bg-white text-black shadow-md transition hover:bg-gray-100 dark:border-white/10 dark:bg-gray-900 dark:text-white dark:hover:bg-gray-800"
          >
            <ChevronLeft size={20} />
          </button>
          <button
            type="button"
            onClick={() => scrollByTanda(1)}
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
