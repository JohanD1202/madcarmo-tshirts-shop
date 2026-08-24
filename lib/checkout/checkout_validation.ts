import type { CheckoutBuyerInfo } from '@/types/checkout'
import { isValidDocumentType, isValidDocumentNumber } from '@/lib/utils/document_validation'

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
  | 'recipientDocumentType'
  | 'recipientDocumentNumber'

export type CheckoutBuyerInfoErrors = Partial<Record<CheckoutBuyerInfoField, string>>

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const PHONE_REGEX = /^[0-9+()\s-]{7,20}$/
const NAME_REGEX = /^[A-Za-zÀ-ÿ\s]{2,}$/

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

  if (!isValidDocumentType(customer.documentType)) {
    errors.documentType = 'Selecciona un tipo de documento'
  }

  const documentNumber = customer.documentNumber.trim()
  if (!documentNumber) {
    errors.documentNumber = 'El número de documento es requerido'
  } else if (!isValidDocumentNumber(customer.documentType, documentNumber)) {
    errors.documentNumber = 'Ingresa un número de documento válido para el tipo seleccionado'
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
// método de entrega. El documento del destinatario es obligatorio (aunque
// recipient_document_type/number sigan siendo nullable en la base de
// datos — la restricción es solo de la capa de aplicación, mismo criterio
// que ya usa el resto del checkout): se autocompleta una vez desde el
// documento del comprador (ver handleContinueBuyerInfo en
// app/carrito/page.tsx) precisamente para que completarlo no sea trabajo
// extra, pero el campo en sí ya no acepta quedar vacío.
export function validateCheckoutShipping(data: CheckoutBuyerInfo): CheckoutBuyerInfoErrors {
  const errors: CheckoutBuyerInfoErrors = {}
  const { shippingAddress, recipient } = data

  if (!NAME_REGEX.test(recipient.name.trim())) {
    errors.recipientName = 'Ingresa un nombre de destinatario válido'
  }

  if (!isValidDocumentType(recipient.documentType)) {
    errors.recipientDocumentType = 'Selecciona un tipo de documento'
  }

  const recipientDocumentNumber = recipient.documentNumber.trim()
  if (!recipientDocumentNumber) {
    errors.recipientDocumentNumber = 'El número de documento del destinatario es requerido'
  } else if (!isValidDocumentNumber(recipient.documentType, recipientDocumentNumber)) {
    errors.recipientDocumentNumber = 'Ingresa un número de documento válido para el tipo seleccionado'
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
