import type { DocumentType } from './database'
import type { ShippingReason } from '@/lib/shipping/shipping_engine'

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
  // Checkbox "Quiero recibir el boletín informativo con promociones" (Paso 2,
  // primer checkbox — ver BuyerInfoForm.tsx). No tiene columna propia ni se
  // envía al pedido: al continuar del paso 2, si está marcado, CarritoPage
  // dispara la MISMA suscripción al Newsletter que el modal del Footer y el
  // formulario de /contacto (subscribeEmailToNewsletter -> MailerLite), como
  // efecto secundario independiente que nunca bloquea el checkout. Opcional
  // en el tipo: los consumidores del pedido (payload, validación, creación)
  // no lo necesitan ni deben depender de él. Un blob de una sesión anterior
  // a este campo no lo trae — checkout_storage.ts lo normaliza a false.
  newsletterOptIn?: boolean
}

export type CheckoutSummary = {
  itemCount: number
  // Precio original total, antes de descuento (ver CartTotals.originalSubtotal).
  subtotal: number
  discount: number
  // % efectivo de descuento sobre subtotal (0 si no hay descuento).
  discountPercent: number
  // Vista previa del cupón de descuento ya aplicado en este checkout (ver
  // hooks/useDiscountCode.ts) — SOLO para mostrarlo antes de pagar, nunca
  // lo que realmente se cobra: prepare_wompi_payment vuelve a validar el
  // código y a calcular el monto desde cero en servidor (ver
  // evaluate_discount_code). 0/null mientras no hay ningún cupón aplicado.
  discountCodeAmount: number
  discountCodePercent: number
  discountCodeApplied: string | null
  // true si el envío es gratis por CUALQUIER motivo: promoción de envío
  // gratis vigente, subtotal ≥ umbral, o ciudad con envío gratis (ej. Tuluá).
  // Ver resolveShipping en lib/shipping/shipping_engine.ts.
  freeShipping: boolean
  // Costo de envío a mostrar. null = "por calcular" (todavía no se eligió
  // ciudad y no es gratis por promoción/umbral). 0 cuando freeShipping es true.
  shippingCost: number | null
  // Por qué se calculó así el envío (separado de cómo se muestra). null
  // mientras shippingCost es null.
  shippingReason: ShippingReason | null
  // Total final a mostrar al comprador (ya con discountCodeAmount restado).
  total: number
}

// Madcarmo solo ofrece envío a domicilio por ahora. Se modela como unión
// de un solo valor (en vez de un boolean) para que agregar un método nuevo
// en el futuro (ej. 'pickup') sea extender esta unión y la lista de
// opciones en DeliveryMethodStep, sin tocar el resto del flujo.
export type CheckoutDeliveryMethod = 'standard'

export type CheckoutStepId = 'summary' | 'buyer' | 'delivery' | 'payment'

export type CheckoutStepStatus = 'complete' | 'active' | 'locked'
