import type { CheckoutDocumentType } from '@/types/checkout'

export const CHECKOUT_BUYER_INFO_STORAGE_KEY = 'madcarmo:checkout:buyer-info'

// Mismos valores que el CHECK de profiles.document_type / orders.recipient_document_type.
export const DOCUMENT_TYPE_OPTIONS: { value: CheckoutDocumentType; label: string }[] = [
  { value: 'CC', label: 'Cédula de ciudadanía' },
  { value: 'CE', label: 'Cédula de extranjería' },
  { value: 'NIT', label: 'NIT' },
  { value: 'PPT', label: 'Permiso por Protección Temporal' },
  { value: 'PA', label: 'Pasaporte' },
]
