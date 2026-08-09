import type { CheckoutDocumentType } from '@/types/checkout'

export const CHECKOUT_BUYER_INFO_STORAGE_KEY = 'madcarmo:checkout:buyer-info'

// sessionStorage (no localStorage): solo necesita sobrevivir el viaje a
// /login y de vuelta dentro de la misma pestaña — a diferencia de
// CheckoutBuyerInfo, no debe persistir indefinidamente entre visitas
// distintas (ver checkout_step_storage.ts).
export const CHECKOUT_STEP_STORAGE_KEY = 'madcarmo:checkout:step'

// Mismos valores que el CHECK de profiles.document_type / orders.recipient_document_type.
export const DOCUMENT_TYPE_OPTIONS: { value: CheckoutDocumentType; label: string }[] = [
  { value: 'CC', label: 'Cédula de ciudadanía' },
  { value: 'CE', label: 'Cédula de extranjería' },
  { value: 'NIT', label: 'NIT' },
  { value: 'PPT', label: 'Permiso por Protección Temporal' },
  { value: 'PA', label: 'Pasaporte' },
]
