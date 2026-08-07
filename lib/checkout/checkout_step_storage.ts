import { CHECKOUT_STEP_STORAGE_KEY } from './checkout_constants'

const MIN_STEP = 1
const MAX_STEP = 4

// Único propósito: sobrevivir la ida y vuelta a /login sin reiniciar el
// checkout en el paso 1 (ver requisito "debe regresar específicamente al
// punto 3, donde estaba"). Mismo patrón defensivo try/catch que
// checkout_storage.ts, pero en sessionStorage — ver comentario en
// checkout_constants.ts sobre por qué no es localStorage.
export function loadCheckoutStep(): number | null {
  if (typeof window === 'undefined') return null

  try {
    const raw = window.sessionStorage.getItem(CHECKOUT_STEP_STORAGE_KEY)
    if (!raw) return null

    const step = Number(raw)
    return Number.isInteger(step) && step >= MIN_STEP && step <= MAX_STEP ? step : null
  } catch {
    return null
  }
}

export function saveCheckoutStep(step: number): void {
  if (typeof window === 'undefined') return

  try {
    window.sessionStorage.setItem(CHECKOUT_STEP_STORAGE_KEY, String(step))
  } catch {
    // sessionStorage no disponible (modo privado, cuota excedida, etc). El
    // checkout sigue funcionando, solo sin recordar el paso tras un login.
  }
}

export function clearCheckoutStep(): void {
  if (typeof window === 'undefined') return

  try {
    window.sessionStorage.removeItem(CHECKOUT_STEP_STORAGE_KEY)
  } catch {
    // no-op
  }
}
