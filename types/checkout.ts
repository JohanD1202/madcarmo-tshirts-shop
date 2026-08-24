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
// documentNumber se autocompletan UNA sola vez con los del comprador al
// continuar del paso 2 al 3 (mismo criterio "pristine, solo si sigue
// vacío" que ya usa el teléfono de envío, ver handleContinueBuyerInfo en
// app/carrito/page.tsx) — el destinatario puede no ser quien compra, así
// que ambos campos siguen siendo editables después de autocompletarse, y
// son obligatorios (ver validateCheckoutShipping).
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
  // Checkbox "Guarda esta dirección para futuras compras" (Paso 3, ver
  // DeliveryMethodStep.tsx) — vive acá (no en un useState suelto de
  // CarritoPage) específicamente para sobrevivir el viaje de ida y vuelta a
  // /login sin perderse (mismo mecanismo de localStorage, ver
  // checkout_storage.ts, que ya persiste el resto de CheckoutBuyerInfo).
  // No tiene columna propia: nunca se envía a create_checkout_order, solo
  // decide si CarritoPage llama a addAddressAction al continuar/volver
  // autenticado.
  saveAddressForFuture: boolean
}

export type CheckoutSummary = {
  itemCount: number
  // Precio original total, antes de descuento (ver CartTotals.originalSubtotal).
  subtotal: number
  discount: number
  // % efectivo de descuento sobre subtotal (0 si no hay descuento).
  discountPercent: number
  // Vista previa del descuento de primera compra del Newsletter (ver
  // getNewsletterCheckoutBenefitAction) — SOLO para mostrarlo antes de
  // pagar, nunca lo que realmente se cobra: create_checkout_order vuelve a
  // calcular esto desde cero en servidor. 0 mientras no se conoce el correo
  // del comprador o no es elegible (nunca un -X% ficticio, ver requisito 26).
  newsletterDiscount: number
  newsletterDiscountPercent: number
  newsletterEligible: boolean
  // true si algún item tiene envío gratis vigente o si el subtotal alcanza
  // el umbral automático (ver freeShipping en types/cart.ts / computeCartTotals).
  freeShipping: boolean
  // null representa "se calculará" (aún no hay lógica de envío)
  shippingCost: number | null
  // Total final a mostrar al comprador (ya con newsletterDiscount restado).
  total: number
  // Mismo total, pero SIN restar newsletterDiscount — es lo que se envía
  // como p_total a create_checkout_order (ver checkout_order_payload.ts):
  // el servidor resta su propio cálculo verificado del descuento Newsletter
  // a partir de este valor, nunca de `total` (que ya lo trae restado del
  // lado del cliente) — restarlo dos veces cobraría de menos.
  totalBeforeNewsletterDiscount: number
}

// Madcarmo solo ofrece envío a domicilio por ahora. Se modela como unión
// de un solo valor (en vez de un boolean) para que agregar un método nuevo
// en el futuro (ej. 'pickup') sea extender esta unión y la lista de
// opciones en DeliveryMethodStep, sin tocar el resto del flujo.
export type CheckoutDeliveryMethod = 'standard'

export type CheckoutStepId = 'summary' | 'buyer' | 'delivery' | 'payment'

export type CheckoutStepStatus = 'complete' | 'active' | 'locked'
