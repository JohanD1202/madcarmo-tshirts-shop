import type { CheckoutBuyerInfo } from '@/types/checkout'
import { CHECKOUT_BUYER_INFO_STORAGE_KEY } from './checkout_constants'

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

export function loadCheckoutBuyerInfo(): CheckoutBuyerInfo {
  if (typeof window === 'undefined') return EMPTY_BUYER_INFO

  try {
    const raw = window.localStorage.getItem(CHECKOUT_BUYER_INFO_STORAGE_KEY)
    if (!raw) return EMPTY_BUYER_INFO

    const parsed: unknown = JSON.parse(raw)
    if (!isValidBuyerInfo(parsed)) return EMPTY_BUYER_INFO

    // saveAddressForFuture se agregó después de que este storage ya
    // existiera — un blob guardado por una sesión anterior a este cambio no
    // lo trae. Se normaliza acá (en vez de exigirlo en isValidBuyerInfo)
    // para no invalidar y descartar TODO el resto de un checkout ya en
    // progreso solo por la ausencia de este campo nuevo.
    const saveAddressForFuture = (parsed as Record<string, unknown>).saveAddressForFuture
    return { ...parsed, saveAddressForFuture: typeof saveAddressForFuture === 'boolean' ? saveAddressForFuture : false }
  } catch {
    return EMPTY_BUYER_INFO
  }
}

export function saveCheckoutBuyerInfo(data: CheckoutBuyerInfo): void {
  if (typeof window === 'undefined') return

  try {
    window.localStorage.setItem(CHECKOUT_BUYER_INFO_STORAGE_KEY, JSON.stringify(data))
  } catch {
    // localStorage no disponible (modo privado, cuota excedida, etc). El formulario
    // sigue funcionando en memoria durante la sesión.
  }
}
