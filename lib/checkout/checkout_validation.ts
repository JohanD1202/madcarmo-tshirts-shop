import type { CheckoutBuyerInfo } from '@/types/checkout'
import { DOCUMENT_TYPE_OPTIONS } from './checkout_constants'

export type CheckoutBuyerInfoField =
  | 'firstName'
  | 'secondName'
  | 'lastName'
  | 'secondLastName'
  | 'email'
  | 'phone'
  | 'documentType'
  | 'documentNumber'
  | 'ageConfirmed'
  | 'habeasDataAccepted'
  | 'department'
  | 'city'
  | 'address'
  | 'neighborhood'
  | 'recipientName'
  | 'shippingPhone'
  | 'recipientDocumentNumber'

export type CheckoutBuyerInfoErrors = Partial<Record<CheckoutBuyerInfoField, string>>

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_REGEX = /^[0-9+()\s-]{7,20}$/
const NAME_REGEX = /^[A-Za-zÀ-ÿ\s]{2,}$/
// Solo letras, números y guion (NIT usa dígito de verificación con guion);
// sin espacios, ni al inicio/fin ni en medio del número.
const DOCUMENT_NUMBER_REGEX = /^[A-Za-z0-9-]{4,15}$/
const DOCUMENT_TYPES = new Set(DOCUMENT_TYPE_OPTIONS.map((option) => option.value))

// Validación del "Información del comprador": nombre, documento, contacto
// y las dos declaraciones legales. No incluye dirección de envío ni
// destinatario — esos se validan por separado (validateCheckoutShipping),
// porque ahora viven en el paso de método de entrega.
export function validateCheckoutBuyerInfo(data: CheckoutBuyerInfo): CheckoutBuyerInfoErrors {
  const errors: CheckoutBuyerInfoErrors = {}
  const { customer } = data

  if (!NAME_REGEX.test(customer.firstName.trim())) {
    errors.firstName = 'Ingresa un primer nombre válido'
  }

  if (customer.secondName.trim() && !NAME_REGEX.test(customer.secondName.trim())) {
    errors.secondName = 'Ingresa un segundo nombre válido'
  }

  if (!NAME_REGEX.test(customer.lastName.trim())) {
    errors.lastName = 'Ingresa un primer apellido válido'
  }

  if (customer.secondLastName.trim() && !NAME_REGEX.test(customer.secondLastName.trim())) {
    errors.secondLastName = 'Ingresa un segundo apellido válido'
  }

  if (!EMAIL_REGEX.test(customer.email.trim())) {
    errors.email = 'Ingresa un correo electrónico válido'
  }

  const phoneDigits = customer.phone.replace(/\D/g, '')
  if (!PHONE_REGEX.test(customer.phone.trim()) || phoneDigits.length < 7) {
    errors.phone = 'Ingresa un teléfono válido'
  }

  if (!DOCUMENT_TYPES.has(customer.documentType as (typeof DOCUMENT_TYPE_OPTIONS)[number]['value'])) {
    errors.documentType = 'Selecciona un tipo de documento'
  }

  const documentNumber = customer.documentNumber.trim()
  if (!documentNumber) {
    errors.documentNumber = 'El número de documento es requerido'
  } else if (documentNumber.includes(' ') || !DOCUMENT_NUMBER_REGEX.test(documentNumber)) {
    errors.documentNumber = 'Ingresa un número de documento válido (sin espacios ni caracteres especiales)'
  }

  if (!data.ageConfirmed) {
    errors.ageConfirmed = 'Debes declarar que eres mayor de edad para continuar'
  }

  if (!data.habeasDataAccepted) {
    errors.habeasDataAccepted = 'Debes aceptar la Política de Tratamiento de Datos Personales para continuar'
  }

  return errors
}

// Validación del paso "Método de entrega": datos de envío y destinatario.
// Se evalúa aparte porque solo aplica una vez que el usuario seleccionó el
// método de entrega. El documento del destinatario es opcional (igual que
// en la base de datos: recipient_document_type/number son nullable) —
// solo se valida el formato si el usuario lo llena.
export function validateCheckoutShipping(data: CheckoutBuyerInfo): CheckoutBuyerInfoErrors {
  const errors: CheckoutBuyerInfoErrors = {}
  const { shippingAddress, recipient } = data

  if (!NAME_REGEX.test(recipient.name.trim())) {
    errors.recipientName = 'Ingresa un nombre de destinatario válido'
  }

  const recipientDocumentNumber = recipient.documentNumber.trim()
  if (recipientDocumentNumber && !DOCUMENT_NUMBER_REGEX.test(recipientDocumentNumber)) {
    errors.recipientDocumentNumber = 'Ingresa un número de documento válido (sin espacios ni caracteres especiales)'
  }

  const shippingPhoneDigits = shippingAddress.phone.replace(/\D/g, '')
  if (!PHONE_REGEX.test(shippingAddress.phone.trim()) || shippingPhoneDigits.length < 7) {
    errors.shippingPhone = 'Ingresa un teléfono de envío válido'
  }

  if (!shippingAddress.department.trim()) {
    errors.department = 'El departamento es requerido'
  }

  if (!shippingAddress.city.trim()) {
    errors.city = 'El municipio es requerido'
  }

  if (!shippingAddress.address.trim()) {
    errors.address = 'La dirección es requerida'
  }

  if (!shippingAddress.neighborhood.trim()) {
    errors.neighborhood = 'El barrio o conjunto es requerido'
  }

  return errors
}
