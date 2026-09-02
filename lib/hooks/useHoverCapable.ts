'use client'

import { useEffect, useState } from 'react'

// `true` solo en dispositivos con hover real (mouse/trackpad). En táctil
// (celulares, tablets) devuelve `false` — las tarjetas de presentación de
// producto lo consultan para NO ejecutar ningún efecto de hover ahí (el
// crossfade a la imagen secundaria, el panel/stepper de compra rápida que
// asoma al pasar el mouse). En móvil esas interacciones se disparaban al
// tocar (los navegadores táctiles sintetizan `mouseenter` en el primer tap)
// y dejaban la tarjeta en un estado raro.
//
// SSR-safe: arranca en `false` y se resuelve tras montar (mismo criterio
// que RecommendedProductsCarousel con `prefers-reduced-motion`), así el
// primer render del cliente coincide con el del servidor y no hay mismatch
// de hidratación. Un desktop "pierde" el hover solo durante el primer
// frame tras cargar, cuando nadie está haciendo hover todavía.
export function useHoverCapable(): boolean {
  const [hoverCapable, setHoverCapable] = useState(false)

  useEffect(() => {
    const query = window.matchMedia('(hover: hover) and (pointer: fine)')
    queueMicrotask(() => setHoverCapable(query.matches))
    const handleChange = (event: MediaQueryListEvent) => setHoverCapable(event.matches)
    query.addEventListener('change', handleChange)
    return () => query.removeEventListener('change', handleChange)
  }, [])

  return hoverCapable
}
