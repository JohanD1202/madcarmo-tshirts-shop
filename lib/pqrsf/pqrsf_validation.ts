import { validateEmail } from '@/lib/auth/auth_form_validation'
import {
  PQRSF_CASE_TYPE_VALUES,
  PQRSF_DOCUMENT_TYPE_VALUES,
  PQRSF_REASON_OPTIONS,
} from '@/lib/pqrsf/pqrsf_constants'

// Validación del formulario /contacto. Se usa TANTO en el cliente (feedback
// inmediato) como en el servidor (submitPqrsfAction) — nunca se confía solo
// en el navegador (FASE 13). Función pura, sin dependencias de red.

export type PqrsfFormInput = {
  fullName: string
  documentType: string
  documentNumber: string
  email: string
  phone: string
  caseType: string
  reason: string
  subject: string
  details: string
  acceptedTerms: boolean
  // Opcional — solo si el formulario ofrece relacionar un pedido. Hoy no lo
  // hace; el campo existe para no cambiar la firma cuando se agregue.
  orderId?: string | null
}

export type PqrsfFieldKey = Exclude<keyof PqrsfFormInput, 'orderId'>

export type PqrsfValidationErrors = Partial<Record<PqrsfFieldKey, string>>

// Mismo criterio que checkout_validation.ts (PHONE_REGEX + >= 7 dígitos).
const PHONE_REGEX = /^[0-9+()\s-]{7,20}$/

// Número de documento por tipo. CC/TI/CE numéricos; NIT admite dígito de
// verificación; PPT/Pasaporte alfanuméricos (mismo espíritu que
// lib/utils/document_validation.ts, con TI añadido — numérico como la CC).
const DOCUMENT_NUMBER_PATTERNS: Record<string, RegExp> = {
  CC: /^[0-9]{4,15}$/,
  TI: /^[0-9]{4,15}$/,
  CE: /^[0-9]{4,15}$/,
  NIT: /^[0-9]{4,15}(-[0-9])?$/,
  PPT: /^[A-Za-z0-9]{4,15}$/,
  PA: /^[A-Za-z0-9]{4,15}$/,
}

export function validatePqrsfInput(input: PqrsfFormInput): PqrsfValidationErrors {
  const errors: PqrsfValidationErrors = {}

  const fullName = input.fullName?.trim() ?? ''
  if (fullName.length < 2) {
    errors.fullName = 'Ingresa tu nombre completo'
  } else if (fullName.length > 150) {
    errors.fullName = 'El nombre es demasiado largo'
  }

  if (!PQRSF_DOCUMENT_TYPE_VALUES.includes(input.documentType)) {
    errors.documentType = 'Selecciona un tipo de documento'
  }

  const documentNumber = input.documentNumber?.trim() ?? ''
  const docPattern = DOCUMENT_NUMBER_PATTERNS[input.documentType]
  if (!documentNumber) {
    errors.documentNumber = 'Ingresa tu número de documento'
  } else if (docPattern && !docPattern.test(documentNumber)) {
    errors.documentNumber = 'El número de documento no es válido para el tipo seleccionado'
  } else if (!docPattern && !/^[A-Za-z0-9-]{4,20}$/.test(documentNumber)) {
    errors.documentNumber = 'El número de documento no es válido'
  }

  const emailError = validateEmail(input.email?.trim() ?? '')
  if (emailError) errors.email = emailError

  const phone = input.phone?.trim() ?? ''
  const phoneDigits = phone.replace(/\D/g, '')
  if (!phone) {
    errors.phone = 'Ingresa tu teléfono'
  } else if (!PHONE_REGEX.test(phone) || phoneDigits.length < 7) {
    errors.phone = 'Ingresa un teléfono válido'
  }

  if (!(PQRSF_CASE_TYPE_VALUES as readonly string[]).includes(input.caseType)) {
    errors.caseType = 'Selecciona un tipo de caso'
  }

  const reason = input.reason?.trim() ?? ''
  if (!reason) {
    errors.reason = 'Selecciona un motivo'
  } else if (!PQRSF_REASON_OPTIONS.includes(reason)) {
    errors.reason = 'Selecciona un motivo válido de la lista'
  }

  const subject = input.subject?.trim() ?? ''
  if (subject.length < 3) {
    errors.subject = 'Ingresa un asunto'
  } else if (subject.length > 200) {
    errors.subject = 'El asunto es demasiado largo'
  }

  const details = input.details?.trim() ?? ''
  if (details.length < 10) {
    errors.details = 'Cuéntanos tu caso con un poco más de detalle'
  } else if (details.length > 5000) {
    errors.details = 'El texto es demasiado largo (máximo 5000 caracteres)'
  }

  if (!input.acceptedTerms) {
    errors.acceptedTerms =
      'Debes aceptar los Términos y Condiciones y autorizar el tratamiento de tus datos para continuar'
  }

  return errors
}

export function hasPqrsfErrors(errors: PqrsfValidationErrors): boolean {
  return Object.keys(errors).length > 0
}
