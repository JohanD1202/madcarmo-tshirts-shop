// madcarmo:<área>:<clave>, mismo formato que
// lib/newsletter/newsletter_promo_dismissed_store.ts (de donde se copia este
// patrón tal cual) y que CART_STORAGE_KEY/CHECKOUT_STEP_STORAGE_KEY. Clave
// propia (independiente de la del Newsletter): cerrar el acceso flotante de
// la encuesta no debe ocultar el del Newsletter ni viceversa. Guarda
// ÚNICAMENTE si el usuario ocultó el acceso flotante — no tiene relación con
// si respondió o no la encuesta (eso vive en Supabase, ver
// satisfaction_surveys), ni con el modal en sí (que sigue abriéndose desde
// cualquier otro lugar, ej. Centro de Ayuda, aunque la barra esté oculta).
const SURVEY_PROMO_DISMISSED_STORAGE_KEY = 'madcarmo:survey:promo-dismissed'

// useSyncExternalStore para leer/escribir en localStorage si el usuario ya
// ocultó el acceso flotante de la encuesta — mismo patrón EXACTO que
// newsletter_promo_dismissed_store.ts (evita el parpadeo de hidratación de
// leer localStorage con useState+useEffect: el snapshot del cliente se
// calcula una sola vez al cargar el módulo, el del servidor siempre es
// `false`).
type Listener = () => void

let dismissed = false
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
  try {
    dismissed = window.localStorage.getItem(SURVEY_PROMO_DISMISSED_STORAGE_KEY) === 'true'
  } catch {
    dismissed = false
  }
}

export function subscribeSurveyPromoDismissed(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getSurveyPromoDismissedSnapshot(): boolean {
  return dismissed
}

export function getServerSurveyPromoDismissedSnapshot(): boolean {
  return false
}

// Llamado únicamente después de que la animación de salida de la barra
// termina (ver SurveyPromoBar) — nunca antes, para que el cierre se vea
// suave en vez de instantáneo.
export function dismissSurveyPromo(): void {
  dismissed = true
  try {
    window.localStorage.setItem(SURVEY_PROMO_DISMISSED_STORAGE_KEY, 'true')
  } catch {
    // Sin persistencia disponible (modo privado, cuota excedida, etc.) — la
    // barra igual queda oculta en memoria por el resto de esta sesión.
  }
  emit()
}
