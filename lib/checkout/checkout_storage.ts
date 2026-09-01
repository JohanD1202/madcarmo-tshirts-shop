import type { CheckoutBuyerInfo } from '@/types/checkout'
import { CHECKOUT_BUYER_INFO_STORAGE_KEY } from './checkout_constants'
import { GUEST_IDENTITY } from '@/lib/auth/client_identity'

export const EMPTY_BUYER_INFO: CheckoutBuyerInfo = {
  customer: {
    firstName: '',
    secondName: '',
    lastName: '',
    secondLastName: '',
    email: '',
    phone: '',
    documentType: '',
    documentNumber: '',
  },
  shippingAddress: { department: '', city: '', address: '', neighborhood: '', complement: '', phone: '' },
  recipient: { name: '', editedManually: false, documentType: '', documentNumber: '' },
  notes: '',
  ageConfirmed: false,
  habeasDataAccepted: false,
  saveAddressForFuture: false,
  newsletterOptIn: false,
}

function isValidBuyerInfo(value: unknown): value is CheckoutBuyerInfo {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Record<string, unknown>

  const customer = data.customer as Record<string, unknown> | undefined
  const address = data.shippingAddress as Record<string, unknown> | undefined
  const recipient = data.recipient as Record<string, unknown> | undefined
  if (typeof customer !== 'object' || customer === null) return false
  if (typeof address !== 'object' || address === null) return false
  if (typeof recipient !== 'object' || recipient === null) return false

  return (
    typeof customer.firstName === 'string' &&
    typeof customer.secondName === 'string' &&
    typeof customer.lastName === 'string' &&
    typeof customer.secondLastName === 'string' &&
    typeof customer.email === 'string' &&
    typeof customer.phone === 'string' &&
    typeof customer.documentType === 'string' &&
    typeof customer.documentNumber === 'string' &&
    typeof address.department === 'string' &&
    typeof address.city === 'string' &&
    typeof address.address === 'string' &&
    typeof address.neighborhood === 'string' &&
    typeof address.complement === 'string' &&
    typeof address.phone === 'string' &&
    typeof recipient.name === 'string' &&
    typeof recipient.editedManually === 'boolean' &&
    typeof recipient.documentType === 'string' &&
    typeof recipient.documentNumber === 'string' &&
    typeof data.notes === 'string' &&
    typeof data.ageConfirmed === 'boolean' &&
    typeof data.habeasDataAccepted === 'boolean'
  )
}

function parseBuyerInfo(raw: string | null): CheckoutBuyerInfo {
  if (!raw) return EMPTY_BUYER_INFO

  try {
    const parsed: unknown = JSON.parse(raw)
    if (!isValidBuyerInfo(parsed)) return EMPTY_BUYER_INFO

    // saveAddressForFuture y newsletterOptIn se agregaron después de que
    // este storage ya existiera — un blob guardado por una sesión anterior a
    // esos cambios no los trae. Se normalizan acá (en vez de exigirlos en
    // isValidBuyerInfo) para no invalidar y descartar TODO el resto de un
    // checkout ya en progreso solo por la ausencia de un campo nuevo.
    const record = parsed as Record<string, unknown>
    const saveAddressForFuture = record.saveAddressForFuture
    const newsletterOptIn = record.newsletterOptIn
    return {
      ...parsed,
      saveAddressForFuture: typeof saveAddressForFuture === 'boolean' ? saveAddressForFuture : false,
      newsletterOptIn: typeof newsletterOptIn === 'boolean' ? newsletterOptIn : false,
    }
  } catch {
    return EMPTY_BUYER_INFO
  }
}

function accountStorageKey(identity: string): string {
  return `${CHECKOUT_BUYER_INFO_STORAGE_KEY}:${identity}`
}

// Invitado (sin sesión): sessionStorage — se destruye sola al cerrar la
// pestaña/navegador, así que nunca queda un borrador de checkout de
// invitado almacenado de forma persistente (requisito de aislamiento, ver
// checkout_buyer_info_store.ts). Autenticado: localStorage bajo una clave
// propia de esa cuenta, para que dos cuentas en el mismo navegador nunca
// compartan ni se pisen el borrador.
export function loadCheckoutBuyerInfo(identity: string): CheckoutBuyerInfo {
  if (typeof window === 'undefined') return EMPTY_BUYER_INFO

  try {
    if (identity === GUEST_IDENTITY) {
      return parseBuyerInfo(window.sessionStorage.getItem(CHECKOUT_BUYER_INFO_STORAGE_KEY))
    }
    return parseBuyerInfo(window.localStorage.getItem(accountStorageKey(identity)))
  } catch {
    return EMPTY_BUYER_INFO
  }
}

export function saveCheckoutBuyerInfo(identity: string, data: CheckoutBuyerInfo): void {
  if (typeof window === 'undefined') return

  try {
    if (identity === GUEST_IDENTITY) {
      window.sessionStorage.setItem(CHECKOUT_BUYER_INFO_STORAGE_KEY, JSON.stringify(data))
    } else {
      window.localStorage.setItem(accountStorageKey(identity), JSON.stringify(data))
    }
  } catch {
    // localStorage/sessionStorage no disponible (modo privado, cuota excedida,
    // etc). El formulario sigue funcionando en memoria durante la sesión.
  }
}

export function clearGuestCheckoutBuyerInfo(): void {
  if (typeof window === 'undefined') return

  try {
    window.sessionStorage.removeItem(CHECKOUT_BUYER_INFO_STORAGE_KEY)
  } catch {
    // no-op
  }
}

// "Pristine" a nivel de todo el objeto — mismo criterio que ya usaban los
// checks puntuales de app/carrito/page.tsx (comparar unos pocos campos
// contra vacío) pero generalizado a todo CheckoutBuyerInfo, para decidir si
// un borrador de invitado tiene algo real que adoptar al iniciar sesión
// (ver checkout_buyer_info_store.ts).
export function isBuyerInfoEmpty(data: CheckoutBuyerInfo): boolean {
  return JSON.stringify(data) === JSON.stringify(EMPTY_BUYER_INFO)
}
