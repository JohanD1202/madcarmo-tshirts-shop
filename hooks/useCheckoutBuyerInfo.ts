'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import type { CheckoutBuyerInfo, CheckoutDocumentType } from '@/types/checkout'
import type { Address } from '@/types/database'
import type { CheckoutProfileAutofill } from './useCheckoutProfileAutofill'
import {
  subscribeCheckoutBuyerInfoStore,
  getCheckoutBuyerInfoSnapshot,
  getServerCheckoutBuyerInfoSnapshot,
  getCheckoutBuyerInfoHydratedSnapshot,
  getServerCheckoutBuyerInfoHydratedSnapshot,
  setCheckoutBuyerInfo,
} from '@/lib/checkout/checkout_buyer_info_store'
import {
  validateCheckoutBuyerInfo,
  validateCheckoutShipping,
  type CheckoutBuyerInfoErrors,
  type CheckoutBuyerInfoField,
} from '@/lib/checkout/checkout_validation'
import { computeRecipientName } from '@/lib/checkout/checkout_utils'

const NAME_FIELDS = new Set<keyof CheckoutBuyerInfo['customer']>([
  'firstName',
  'secondName',
  'lastName',
  'secondLastName',
])

type UseCheckoutBuyerInfoResult = {
  data: CheckoutBuyerInfo
  isHydrated: boolean
  errors: CheckoutBuyerInfoErrors
  shippingErrors: CheckoutBuyerInfoErrors
  touched: Partial<Record<CheckoutBuyerInfoField, boolean>>
  submitted: boolean
  shippingSubmitted: boolean
  isValid: boolean
  isShippingValid: boolean
  setCustomerField: (field: keyof Omit<CheckoutBuyerInfo['customer'], 'documentType'>, value: string) => void
  setDocumentType: (value: CheckoutDocumentType) => void
  setAddressField: (field: keyof CheckoutBuyerInfo['shippingAddress'], value: string) => void
  setDepartment: (value: string) => void
  setRecipientName: (value: string) => void
  setRecipientDocumentType: (value: CheckoutDocumentType) => void
  setRecipientDocumentNumber: (value: string) => void
  autofillRecipientDocument: (documentType: CheckoutDocumentType, documentNumber: string) => void
  setNotes: (value: string) => void
  setAgeConfirmed: (value: boolean) => void
  setHabeasDataAccepted: (value: boolean) => void
  setSaveAddressForFuture: (value: boolean) => void
  applySavedAddress: (address: Address) => void
  clearSavedAddress: () => void
  applyProfileInfo: (profile: CheckoutProfileAutofill) => void
  handleBlur: (field: CheckoutBuyerInfoField) => void
  markSubmitted: () => void
  markShippingSubmitted: () => void
}

export function useCheckoutBuyerInfo(): UseCheckoutBuyerInfoResult {
  const data = useSyncExternalStore(
    subscribeCheckoutBuyerInfoStore,
    getCheckoutBuyerInfoSnapshot,
    getServerCheckoutBuyerInfoSnapshot
  )
  const isHydrated = useSyncExternalStore(
    subscribeCheckoutBuyerInfoStore,
    getCheckoutBuyerInfoHydratedSnapshot,
    getServerCheckoutBuyerInfoHydratedSnapshot
  )

  const [touched, setTouched] = useState<Partial<Record<CheckoutBuyerInfoField, boolean>>>({})
  const [submitted, setSubmitted] = useState(false)
  const [shippingSubmitted, setShippingSubmitted] = useState(false)

  const errors = useMemo(() => validateCheckoutBuyerInfo(data), [data])
  const shippingErrors = useMemo(() => validateCheckoutShipping(data), [data])
  const isValid = Object.keys(errors).length === 0
  const isShippingValid = Object.keys(shippingErrors).length === 0

  function setCustomerField(field: keyof Omit<CheckoutBuyerInfo['customer'], 'documentType'>, value: string) {
    const nextCustomer = { ...data.customer, [field]: value }

    // El destinatario se recalcula automáticamente a partir del nombre del
    // comprador mientras no haya sido editado a mano (ver CheckoutRecipient).
    const nextRecipient = NAME_FIELDS.has(field) && !data.recipient.editedManually
      ? { ...data.recipient, name: computeRecipientName(nextCustomer) }
      : data.recipient

    setCheckoutBuyerInfo({ ...data, customer: nextCustomer, recipient: nextRecipient })
  }

  function setDocumentType(value: CheckoutDocumentType) {
    setCheckoutBuyerInfo({ ...data, customer: { ...data.customer, documentType: value } })
  }

  function setAddressField(field: keyof CheckoutBuyerInfo['shippingAddress'], value: string) {
    setCheckoutBuyerInfo({ ...data, shippingAddress: { ...data.shippingAddress, [field]: value } })
  }

  // Cambiar de departamento invalida cualquier municipio ya elegido (los
  // municipios pertenecen a un solo departamento) — se limpia `city` en la
  // misma actualización de estado, no en una llamada aparte a
  // setAddressField, para no perder el nuevo `department` por una carrera
  // entre dos updates que parten del mismo `data` cerrado en este render.
  function setDepartment(value: string) {
    setCheckoutBuyerInfo({ ...data, shippingAddress: { ...data.shippingAddress, department: value, city: '' } })
  }

  function setRecipientName(value: string) {
    setCheckoutBuyerInfo({ ...data, recipient: { ...data.recipient, name: value, editedManually: true } })
  }

  function setRecipientDocumentType(value: CheckoutDocumentType) {
    setCheckoutBuyerInfo({ ...data, recipient: { ...data.recipient, documentType: value } })
  }

  function setRecipientDocumentNumber(value: string) {
    setCheckoutBuyerInfo({ ...data, recipient: { ...data.recipient, documentNumber: value } })
  }

  // Autocompleta AMBOS campos del documento del destinatario en una sola
  // actualización de estado — a diferencia de llamar
  // setRecipientDocumentType() y setRecipientDocumentNumber() por
  // separado, que en la práctica se pisarían entre sí: las dos leen el
  // mismo `data` cerrado en este render (el segundo `setCheckoutBuyerInfo`
  // partiría de `data.recipient` SIN el cambio que acaba de hacer el
  // primero, perdiéndolo). El chequeo "pristine, solo si sigue vacío" vive
  // ACÁ (por campo, no uno solo para los dos) para que autocompletar el
  // tipo nunca dependa de si el número también estaba vacío, y viceversa.
  function autofillRecipientDocument(documentType: CheckoutDocumentType, documentNumber: string) {
    setCheckoutBuyerInfo({
      ...data,
      recipient: {
        ...data.recipient,
        documentType: data.recipient.documentType || documentType,
        documentNumber: data.recipient.documentNumber || documentNumber,
      },
    })
  }

  function setNotes(value: string) {
    setCheckoutBuyerInfo({ ...data, notes: value })
  }

  function setAgeConfirmed(value: boolean) {
    setCheckoutBuyerInfo({ ...data, ageConfirmed: value })
  }

  function setHabeasDataAccepted(value: boolean) {
    setCheckoutBuyerInfo({ ...data, habeasDataAccepted: value })
  }

  function setSaveAddressForFuture(value: boolean) {
    setCheckoutBuyerInfo({ ...data, saveAddressForFuture: value })
  }

  // Autocompleta el paso de envío con una dirección guardada (ver
  // useSavedAddresses / DeliveryMethodStep) — nunca modifica la dirección
  // guardada en sí, solo estos campos del formulario. `phone` no se toca:
  // Address no guarda teléfono (ver 20260806010000_account_addresses.sql),
  // así que el que ya haya en el checkout se conserva. editedManually se
  // marca true por el mismo motivo que setRecipientName: una vez aplicada
  // una dirección guardada, el auto-cálculo desde el nombre del comprador
  // (ver setCustomerField) no debe volver a pisarla.
  function applySavedAddress(address: Address) {
    setCheckoutBuyerInfo({
      ...data,
      shippingAddress: {
        ...data.shippingAddress,
        department: address.department,
        city: address.city,
        address: address.address,
        neighborhood: address.neighborhood,
        complement: address.complement ?? '',
      },
      recipient: { ...data.recipient, name: address.recipient_name, editedManually: true },
    })
  }

  // Desvincula la dirección guardada seleccionada en "Usar otra dirección"
  // (ver DeliveryMethodStep) al volver a elegir el placeholder — limpia
  // ÚNICAMENTE los campos de dirección que applySavedAddress autocompletó
  // (nunca la dirección guardada en sí, ni recipient/phone), dejándolos
  // libres para una dirección completamente nueva. Mismo criterio que
  // applySavedAddress: `phone` no se toca (Address no lo guarda).
  function clearSavedAddress() {
    setCheckoutBuyerInfo({
      ...data,
      shippingAddress: {
        ...data.shippingAddress,
        department: '',
        city: '',
        address: '',
        neighborhood: '',
        complement: '',
      },
    })
  }

  // Autocompleta el paso 2 (BuyerInfoForm) con los Datos personales
  // guardados (Mi Cuenta, tabla `profiles`) — ver useCheckoutProfileAutofill.
  // Igual criterio que applySavedAddress: nunca modifica el perfil en sí,
  // solo estos campos del formulario, y solo los que el perfil realmente
  // trae (`|| data.customer.X` conserva lo ya tipeado si el perfil vino
  // vacío en ese campo, ej. un usuario que nunca completó su teléfono).
  function applyProfileInfo(profile: CheckoutProfileAutofill) {
    setCheckoutBuyerInfo({
      ...data,
      customer: {
        ...data.customer,
        firstName: profile.firstName || data.customer.firstName,
        secondName: profile.secondName || data.customer.secondName,
        lastName: profile.lastName || data.customer.lastName,
        secondLastName: profile.secondLastName || data.customer.secondLastName,
        email: profile.email || data.customer.email,
        phone: profile.phone || data.customer.phone,
        documentType: (profile.documentType || data.customer.documentType) as CheckoutDocumentType | '',
        documentNumber: profile.documentNumber || data.customer.documentNumber,
      },
    })
  }

  function handleBlur(field: CheckoutBuyerInfoField) {
    setTouched((prev) => ({ ...prev, [field]: true }))
  }

  function markSubmitted() {
    setSubmitted(true)
  }

  function markShippingSubmitted() {
    setShippingSubmitted(true)
  }

  return {
    data,
    isHydrated,
    errors,
    shippingErrors,
    touched,
    submitted,
    shippingSubmitted,
    isValid,
    isShippingValid,
    setCustomerField,
    setDocumentType,
    setAddressField,
    setDepartment,
    setRecipientName,
    setRecipientDocumentType,
    setRecipientDocumentNumber,
    autofillRecipientDocument,
    setNotes,
    setAgeConfirmed,
    setHabeasDataAccepted,
    setSaveAddressForFuture,
    applySavedAddress,
    clearSavedAddress,
    applyProfileInfo,
    handleBlur,
    markSubmitted,
    markShippingSubmitted,
  }
}
