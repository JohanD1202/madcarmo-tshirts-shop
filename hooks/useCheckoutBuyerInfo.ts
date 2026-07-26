'use client'

import { useMemo, useState, useSyncExternalStore } from 'react'
import type { CheckoutBuyerInfo } from '@/types/checkout'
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
  type CheckoutBuyerInfoErrors,
  type CheckoutBuyerInfoField,
} from '@/lib/checkout/checkout_validation'

type UseCheckoutBuyerInfoResult = {
  data: CheckoutBuyerInfo
  isHydrated: boolean
  errors: CheckoutBuyerInfoErrors
  touched: Partial<Record<CheckoutBuyerInfoField, boolean>>
  submitted: boolean
  isValid: boolean
  setCustomerField: (field: keyof CheckoutBuyerInfo['customer'], value: string) => void
  setAddressField: (field: keyof CheckoutBuyerInfo['shippingAddress'], value: string) => void
  setNotes: (value: string) => void
  handleBlur: (field: CheckoutBuyerInfoField) => void
  markSubmitted: () => void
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

  const errors = useMemo(() => validateCheckoutBuyerInfo(data), [data])
  const isValid = Object.keys(errors).length === 0

  function setCustomerField(field: keyof CheckoutBuyerInfo['customer'], value: string) {
    setCheckoutBuyerInfo({ ...data, customer: { ...data.customer, [field]: value } })
  }

  function setAddressField(field: keyof CheckoutBuyerInfo['shippingAddress'], value: string) {
    setCheckoutBuyerInfo({ ...data, shippingAddress: { ...data.shippingAddress, [field]: value } })
  }

  function setNotes(value: string) {
    setCheckoutBuyerInfo({ ...data, notes: value })
  }

  function handleBlur(field: CheckoutBuyerInfoField) {
    setTouched((prev) => ({ ...prev, [field]: true }))
  }

  function markSubmitted() {
    setSubmitted(true)
  }

  return {
    data,
    isHydrated,
    errors,
    touched,
    submitted,
    isValid,
    setCustomerField,
    setAddressField,
    setNotes,
    handleBlur,
    markSubmitted,
  }
}
