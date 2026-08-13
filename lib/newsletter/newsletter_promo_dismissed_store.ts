import { NEWSLETTER_PROMO_DISMISSED_STORAGE_KEY } from '@/lib/constants/newsletter_promo'

// useSyncExternalStore para leer/escribir en localStorage si el usuario ya
// cerró la barra lateral del Newsletter — mismo patrón exacto que
// lib/cart/cart_store.ts (evita el parpadeo de hidratación de leer
// localStorage con useState+useEffect: el snapshot del cliente se calcula
// una sola vez al cargar el módulo, el del servidor siempre es `false`).
type Listener = () => void

let dismissed = false
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
  try {
    dismissed = window.localStorage.getItem(NEWSLETTER_PROMO_DISMISSED_STORAGE_KEY) === 'true'
  } catch {
    dismissed = false
  }
}

export function subscribeNewsletterPromoDismissed(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getNewsletterPromoDismissedSnapshot(): boolean {
  return dismissed
}

export function getServerNewsletterPromoDismissedSnapshot(): boolean {
  return false
}

// Llamado únicamente después de que la animación de salida de la barra
// termina (ver NewsletterPromoBar/NewsletterPromo) — nunca antes, para que
// el cierre se vea suave en vez de instantáneo.
export function dismissNewsletterPromo(): void {
  dismissed = true
  try {
    window.localStorage.setItem(NEWSLETTER_PROMO_DISMISSED_STORAGE_KEY, 'true')
  } catch {
    // Sin persistencia disponible (modo privado, cuota excedida, etc.) — la
    // barra igual queda cerrada en memoria por el resto de esta sesión.
  }
  emit()
}
