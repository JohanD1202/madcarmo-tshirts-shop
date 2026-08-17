// madcarmo:<área>:<clave>, mismo formato que
// newsletter_promo_dismissed_store.ts (ver ese archivo para el porqué de
// vivir acá y no en lib/constants/newsletter_promo.ts). Guarda ÚNICAMENTE
// si el auto-open del popup (NewsletterPromo.tsx) ya se disparó alguna vez
// en este navegador — deliberadamente separado de
// NEWSLETTER_PROMO_DISMISSED_STORAGE_KEY (que solo trackea si el usuario
// cerró la barra lateral): cerrar el MODAL con la X/backdrop/Escape no pasa
// por ese flag, así que sin este store una recarga sin haber tocado la
// barra volvía a auto-abrir el popup. Este flag se marca en el momento
// mismo del auto-open (no al cerrar) para que "una sola vez" valga sin
// importar cómo termine cerrándose — X, backdrop, Escape, suscripción
// exitosa, o simplemente navegar a otra página sin cerrarlo.
const NEWSLETTER_PROMO_AUTO_SHOWN_STORAGE_KEY = 'madcarmo:newsletter:promo-auto-shown'

// A propósito SIN useSyncExternalStore/pub-sub acá (a diferencia de
// newsletter_promo_dismissed_store.ts): este flag solo se lee dentro de un
// useEffect (nunca durante el render, nunca decide qué HTML se pinta), así
// que no existe ningún riesgo de mismatch servidor/cliente que necesite
// resolverse vía hook. Usar useSyncExternalStore igual fue precisamente la
// causa raíz de que el aviso reapareciera en cada refresh del Home: ese
// hook, por diseño, usa SIEMPRE el snapshot de servidor (`false`, para
// calzar con el HTML sin hidratar) en el primer render/efecto del cliente y
// recién se autocorrige al valor real en un segundo pase — pero el efecto
// de auto-open es una acción de una sola vez (abre el modal + planta un
// ref-guard) que se disparaba en ESE primer pase con el valor `false`
// desactualizado, antes de que la corrección llegara. Acá, en cambio,
// getNewsletterPromoAutoShownSnapshot() se llama de forma directa (función
// común, no un hook) en el momento exacto en que el efecto corre — ya para
// entonces este módulo terminó de leer localStorage de forma síncrona (ver
// abajo, corre en la carga del módulo, antes de que exista cualquier
// componente montado) así que siempre devuelve el valor real, sin pases
// intermedios con un valor por defecto.
let autoShown = false

if (typeof window !== 'undefined') {
  try {
    autoShown = window.localStorage.getItem(NEWSLETTER_PROMO_AUTO_SHOWN_STORAGE_KEY) === 'true'
  } catch {
    autoShown = false
  }
}

export function getNewsletterPromoAutoShownSnapshot(): boolean {
  return autoShown
}

// Llamado por NewsletterPromo.tsx en el mismo instante en que decide
// auto-abrir el modal — nunca al cerrarlo, para que la garantía de "una
// sola vez" no dependa de que el usuario efectivamente lo cierre.
export function markNewsletterPromoAutoShown(): void {
  autoShown = true
  try {
    window.localStorage.setItem(NEWSLETTER_PROMO_AUTO_SHOWN_STORAGE_KEY, 'true')
  } catch {
    // Sin persistencia disponible (modo privado, cuota excedida, etc.) — el
    // auto-open igual queda marcado en memoria por el resto de esta sesión.
  }
}
