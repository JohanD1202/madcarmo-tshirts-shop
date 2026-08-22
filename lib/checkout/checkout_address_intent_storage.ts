const SAVE_ADDRESS_INTENT_KEY = 'madcarmo:checkout:save-address-intent'

// Marca que el checkout redirigió a /login específicamente para completar
// el checkbox "Guarda esta dirección para futuras compras" (ver
// DeliveryMethodStep.tsx / app/carrito/page.tsx) — sin esto, al volver
// autenticado no hay forma de distinguir "recién autenticado para esto" de
// "ya estaba autenticado de una sesión de checkout anterior", y el
// guardado automático (requisito "si se autentica, guardar la dirección")
// no sabría cuándo dispararse una sola vez. sessionStorage, mismo criterio
// que checkout_step_storage.ts: solo debe sobrevivir la ida y vuelta a
// /login dentro de la misma pestaña, nunca entre visitas distintas.
export function markPendingAddressSaveIntent(): void {
  if (typeof window === 'undefined') return

  try {
    window.sessionStorage.setItem(SAVE_ADDRESS_INTENT_KEY, 'true')
  } catch {
    // sessionStorage no disponible — el guardado automático al volver de
    // /login simplemente no se dispara; el resto del checkout sigue
    // funcionando.
  }
}

export function hasPendingAddressSaveIntent(): boolean {
  if (typeof window === 'undefined') return false

  try {
    return window.sessionStorage.getItem(SAVE_ADDRESS_INTENT_KEY) === 'true'
  } catch {
    return false
  }
}

export function clearPendingAddressSaveIntent(): void {
  if (typeof window === 'undefined') return

  try {
    window.sessionStorage.removeItem(SAVE_ADDRESS_INTENT_KEY)
  } catch {
    // no-op
  }
}
