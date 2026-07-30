import type { CheckoutBuyerInfo } from '@/types/checkout'
import { EMPTY_BUYER_INFO, loadCheckoutBuyerInfo, saveCheckoutBuyerInfo } from './checkout_storage'

type Listener = () => void

let data: CheckoutBuyerInfo = EMPTY_BUYER_INFO
let hydrated = false
const listeners = new Set<Listener>()

function emit(): void {
  listeners.forEach((listener) => listener())
}

if (typeof window !== 'undefined') {
  data = loadCheckoutBuyerInfo()
  hydrated = true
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
  saveCheckoutBuyerInfo(data)
  emit()
}
