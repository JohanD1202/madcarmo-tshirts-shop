import type { CheckoutBuyerInfo } from '@/types/checkout'

export type CheckoutBuyerInfoField =
  | 'firstName'
  | 'lastName'
  | 'email'
  | 'phone'
  | 'department'
  | 'city'
  | 'address'
  | 'postalCode'

export type CheckoutBuyerInfoErrors = Partial<Record<CheckoutBuyerInfoField, string>>

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_REGEX = /^[0-9+()\s-]{7,20}$/
const NAME_REGEX = /^[A-Za-zÀ-ÿ\s]{2,}$/
const POSTAL_CODE_REGEX = /^\d{4,10}$/

export function validateCheckoutBuyerInfo(data: CheckoutBuyerInfo): CheckoutBuyerInfoErrors {
  const errors: CheckoutBuyerInfoErrors = {}
  const { customer, shippingAddress } = data

  if (!NAME_REGEX.test(customer.firstName.trim())) {
    errors.firstName = 'Ingresa un nombre válido'
  }

  if (!NAME_REGEX.test(customer.lastName.trim())) {
    errors.lastName = 'Ingresa un apellido válido'
  }

  if (!EMAIL_REGEX.test(customer.email.trim())) {
    errors.email = 'Ingresa un correo electrónico válido'
  }

  const phoneDigits = customer.phone.replace(/\D/g, '')
  if (!PHONE_REGEX.test(customer.phone.trim()) || phoneDigits.length < 7) {
    errors.phone = 'Ingresa un teléfono válido'
  }

  if (!shippingAddress.department.trim()) {
    errors.department = 'El departamento es requerido'
  }

  if (!shippingAddress.city.trim()) {
    errors.city = 'La ciudad es requerida'
  }

  if (!shippingAddress.address.trim()) {
    errors.address = 'La dirección es requerida'
  }

  const postalCode = shippingAddress.postalCode.trim()
  if (postalCode && !POSTAL_CODE_REGEX.test(postalCode)) {
    errors.postalCode = 'El código postal no es válido'
  }

  return errors
}
