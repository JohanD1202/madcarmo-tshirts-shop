export type CheckoutCustomer = {
  firstName: string
  lastName: string
  email: string
  phone: string
}

export type CheckoutAddress = {
  department: string
  city: string
  address: string
  complement: string
  postalCode: string
}

export type CheckoutBuyerInfo = {
  customer: CheckoutCustomer
  shippingAddress: CheckoutAddress
  notes: string
}

export type CheckoutSummary = {
  itemCount: number
  subtotal: number
  discount: number
  // null representa "se calculará" (aún no hay lógica de envío)
  shippingCost: number | null
  total: number
}

export type CheckoutDeliveryMethod = 'standard' | 'pickup'

export type CheckoutStepId = 'summary' | 'buyer' | 'delivery' | 'payment'

export type CheckoutStepStatus = 'complete' | 'active' | 'locked'
