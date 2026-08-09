import type { DocumentType } from './database'

export type CheckoutDocumentType = DocumentType

// Mapea 1:1 a profiles.first_name / second_name / last_name / second_last_name
// / document_type / document_number. second_name y second_last_name son
// opcionales, igual que en la base de datos.
export type CheckoutCustomer = {
  firstName: string
  secondName: string
  lastName: string
  secondLastName: string
  email: string
  phone: string
  documentType: CheckoutDocumentType | ''
  documentNumber: string
}

// Mapea a orders.shipping_department / shipping_city / shipping_address /
// shipping_neighborhood / shipping_complement / shipping_phone
// (orders.shipping_notes vive aparte, en CheckoutBuyerInfo.notes, porque
// conceptualmente es una nota del pedido, no de la dirección). `phone` es
// el teléfono de contacto para la entrega — independiente de
// customer.phone: quien recibe el pedido no siempre es quien compró.
export type CheckoutAddress = {
  department: string
  city: string
  address: string
  neighborhood: string
  complement: string
  phone: string
}

// Mapea a orders.recipient_name / recipient_document_type /
// recipient_document_number. El nombre por defecto se calcula a partir
// del nombre completo del comprador (ver checkout_utils.ts), pero el
// usuario puede sobrescribirlo manualmente; editedManually evita que ese
// valor manual se vuelva a pisar con el auto-cálculo. documentType/
// documentNumber NO se auto-completan desde el comprador (a propósito: no
// se puede asumir que el destinatario es la misma persona que compra).
export type CheckoutRecipient = {
  name: string
  editedManually: boolean
  documentType: CheckoutDocumentType | ''
  documentNumber: string
}

export type CheckoutBuyerInfo = {
  customer: CheckoutCustomer
  shippingAddress: CheckoutAddress
  recipient: CheckoutRecipient
  // Mapea a orders.shipping_notes.
  notes: string
  // Declaración de mayoría de edad. No tiene columna propia: es un
  // requisito legal de la compra, no un dato del pedido.
  ageConfirmed: boolean
  // Aceptación de la Política de Tratamiento de Datos Personales (Habeas
  // Data). Tampoco tiene columna propia, mismo motivo.
  habeasDataAccepted: boolean
}

export type CheckoutSummary = {
  itemCount: number
  // Precio original total, antes de descuento (ver CartTotals.originalSubtotal).
  subtotal: number
  discount: number
  // % efectivo de descuento sobre subtotal (0 si no hay descuento).
  discountPercent: number
  // true si algún item del carrito tiene envío gratis vigente.
  freeShipping: boolean
  // null representa "se calculará" (aún no hay lógica de envío)
  shippingCost: number | null
  total: number
}

// Madcarmo solo ofrece envío a domicilio por ahora. Se modela como unión
// de un solo valor (en vez de un boolean) para que agregar un método nuevo
// en el futuro (ej. 'pickup') sea extender esta unión y la lista de
// opciones en DeliveryMethodStep, sin tocar el resto del flujo.
export type CheckoutDeliveryMethod = 'standard'

export type CheckoutStepId = 'summary' | 'buyer' | 'delivery' | 'payment'

export type CheckoutStepStatus = 'complete' | 'active' | 'locked'
