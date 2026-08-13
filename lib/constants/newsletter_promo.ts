// Configuración de la promoción "SUSCRÍBETE — 20% OFF" del Newsletter
// (barra lateral + modal, ver components/newsletter/NewsletterPromo.tsx).
// Único punto donde vive el porcentaje/título/imagen — ningún componente
// debe tener el 20 (ni ningún otro valor de acá) escrito aparte.
//
// Forma preparada para una futura pantalla de Admin -> Promociones del
// Newsletter: cuando esa configuración exista en Supabase, esta función
// pasa a leerla de ahí (y a ser async) sin que NewsletterPromo/
// NewsletterPromoBar/NewsletterPromoModal cambien — ya reciben el objeto
// completo como prop, nunca el número suelto.
export type NewsletterPromoConfig = {
  enabled: boolean
  discountPercentage: number
  title: string
  // Ruta de la imagen del modal (columna izquierda, ver referencia visual).
  // Todavía no existe el archivo real a propósito (ver requisito "imagen
  // placeholder") — el modal la usa como CSS background-image, así que
  // mientras el archivo no exista simplemente no se ve nada (nunca un ícono
  // de imagen rota). Basta con agregar el archivo en `public/newsletter/`
  // para que aparezca, sin tocar ningún componente.
  image: string
}

export function getNewsletterPromoConfig(): NewsletterPromoConfig {
  return {
    enabled: true,
    discountPercentage: 20,
    title: 'SUSCRÍBETE',
    image: '/newsletter/promo-placeholder.jpg',
  }
}

// madcarmo:<área>:<clave>, mismo formato que CART_STORAGE_KEY/
// CHECKOUT_STEP_STORAGE_KEY (ver lib/cart/cart_constants.ts,
// lib/checkout/checkout_constants.ts). Guarda ÚNICAMENTE si el usuario
// cerró la barra lateral — nunca se mezcla con el estado real de la
// suscripción (ese vive en Supabase, no en localStorage). Cerrar la barra
// no desuscribe a nadie.
export const NEWSLETTER_PROMO_DISMISSED_STORAGE_KEY = 'madcarmo:newsletter:promo-dismissed'
