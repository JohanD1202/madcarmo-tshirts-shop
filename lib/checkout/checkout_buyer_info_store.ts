import type { CheckoutBuyerInfo } from '@/types/checkout'
import { EMPTY_BUYER_INFO, loadCheckoutBuyerInfo, saveCheckoutBuyerInfo, clearGuestCheckoutBuyerInfo, isBuyerInfoEmpty } from './checkout_storage'
import { clearCheckoutStep } from './checkout_step_storage'
import { clearPendingAddressSaveIntent } from './checkout_address_intent_storage'
import { GUEST_IDENTITY, getCurrentIdentity, isIdentityResolved, onIdentityResolved, onIdentityChange } from '@/lib/auth/client_identity'

type Listener = () => void

let data: CheckoutBuyerInfo = EMPTY_BUYER_INFO
let hydrated = false
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

function hydrate(): void {
  data = loadCheckoutBuyerInfo(getCurrentIdentity())
  hydrated = true
}

let storeInitialized = false

// Mismo criterio que initCartStore (cart_store.ts): el arranque lo dispara
// useCheckoutBuyerInfo desde un useEffect de montaje, no un side-effect de
// módulo — así ningún emit() puede alcanzar un consumidor sin montar durante
// un render del App Router. Idempotente (Strict Mode).
export function initCheckoutBuyerInfoStore(): void {
  if (storeInitialized || typeof window === 'undefined') return
  storeInitialized = true

  if (isIdentityResolved()) {
    hydrate()
    emit()
  } else {
    onIdentityResolved(() => {
      hydrate()
      emit()
    })
  }

  onIdentityChange((next, previous) => {
    if (previous === GUEST_IDENTITY && next !== GUEST_IDENTITY) {
      // Login: si había un borrador tipeado como invitado (ej. a mitad del
      // checkout, ver markPendingAddressSaveIntent en app/carrito/page.tsx),
      // se adopta como el de la cuenta — nunca se pierde lo que la persona
      // ya venía escribiendo. Si no había nada (borrador vacío), se
      // recupera el borrador que esa cuenta ya tuviera guardado de antes.
      const guestData = loadCheckoutBuyerInfo(GUEST_IDENTITY)
      data = isBuyerInfoEmpty(guestData) ? loadCheckoutBuyerInfo(next) : guestData
      saveCheckoutBuyerInfo(next, data)
      clearGuestCheckoutBuyerInfo()
    } else if (next === GUEST_IDENTITY) {
      // Logout: toda la información de checkout de la sesión que se cerró
      // desaparece del estado visible de inmediato — el borrador de la
      // cuenta ya quedó guardado (cada cambio lo persiste), esto solo
      // limpia lo que se MUESTRA y cualquier borrador de invitado que
      // hubiera quedado en esta pestaña.
      data = EMPTY_BUYER_INFO
      clearGuestCheckoutBuyerInfo()
      clearCheckoutStep()
      clearPendingAddressSaveIntent()
    } else {
      data = loadCheckoutBuyerInfo(next)
    }
    emit()
  })
}

export function subscribeCheckoutBuyerInfoStore(listener: Listener): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export function getCheckoutBuyerInfoSnapshot(): CheckoutBuyerInfo {
  return data
}

export function getServerCheckoutBuyerInfoSnapshot(): CheckoutBuyerInfo {
  return EMPTY_BUYER_INFO
}

export function getCheckoutBuyerInfoHydratedSnapshot(): boolean {
  return hydrated
}

export function getServerCheckoutBuyerInfoHydratedSnapshot(): boolean {
  return false
}

export function setCheckoutBuyerInfo(next: CheckoutBuyerInfo): void {
  data = next
  saveCheckoutBuyerInfo(getCurrentIdentity(), data)
  emit()
}
