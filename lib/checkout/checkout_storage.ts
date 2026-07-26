import type { CheckoutBuyerInfo } from '@/types/checkout'
import { CHECKOUT_BUYER_INFO_STORAGE_KEY } from './checkout_constants'

export const EMPTY_BUYER_INFO: CheckoutBuyerInfo = {
  customer: { firstName: '', lastName: '', email: '', phone: '' },
  shippingAddress: { department: '', city: '', address: '', complement: '', postalCode: '' },
  notes: '',
}

function isValidBuyerInfo(value: unknown): value is CheckoutBuyerInfo {
  if (typeof value !== 'object' || value === null) return false
  const data = value as Record<string, unknown>

  const customer = data.customer as Record<string, unknown> | undefined
  const address = data.shippingAddress as Record<string, unknown> | undefined
  if (typeof customer !== 'object' || customer === null) return false
  if (typeof address !== 'object' || address === null) return false

  return (
    typeof customer.firstName === 'string' &&
    typeof customer.lastName === 'string' &&
    typeof customer.email === 'string' &&
    typeof customer.phone === 'string' &&
    typeof address.department === 'string' &&
    typeof address.city === 'string' &&
    typeof address.address === 'string' &&
    typeof address.complement === 'string' &&
    typeof address.postalCode === 'string' &&
    typeof data.notes === 'string'
  )
}

export function loadCheckoutBuyerInfo(): CheckoutBuyerInfo {
  if (typeof window === 'undefined') return EMPTY_BUYER_INFO

  try {
    const raw = window.localStorage.getItem(CHECKOUT_BUYER_INFO_STORAGE_KEY)
    if (!raw) return EMPTY_BUYER_INFO

    const parsed: unknown = JSON.parse(raw)
    return isValidBuyerInfo(parsed) ? parsed : EMPTY_BUYER_INFO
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
