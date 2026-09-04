// ID del contenedor de Google Tag Manager de Madcarmo.
//
// FASE ACTUAL: solo instalación base del contenedor. GTM es la ÚNICA capa
// de gestión de etiquetas — todavía NO hay Google Analytics 4 (el Measurement
// ID G-31S000HRP4 se configurará más adelante DENTRO de GTM, nunca como una
// segunda etiqueta gtag.js en el código), ni eventos de ecommerce, ni
// dataLayer de ecommerce, ni pixeles de terceros.
//
// El valor real se lee de la variable de entorno pública NEXT_PUBLIC_GTM_ID
// (ver .env.example). Debe configurarse en Vercel para los entornos
// Production / Preview / Development. Si la variable no está definida se usa
// como respaldo el contenedor de producción confirmado (GTM-TK7GGQMH), igual
// que el resto del proyecto hace fallback con NEXT_PUBLIC_SITE_URL.
export const GTM_CONTAINER_ID =
  process.env.NEXT_PUBLIC_GTM_ID?.trim() || 'GTM-TK7GGQMH'

// Sanity check barato: un ID de contenedor GTM siempre tiene la forma
// "GTM-XXXXXXX". Si alguien deja la variable en blanco o con un valor
// inválido, no montamos el script (mejor no cargar GTM que cargarlo roto).
export const isValidGtmContainerId = (id: string): boolean =>
  /^GTM-[A-Z0-9]+$/.test(id)
