import { DOCUMENT_TYPE_OPTIONS } from '@/lib/checkout/checkout_constants'

// ============================================================
// Catálogos del formulario de Contacto / PQRSDF (/contacto)
// ============================================================
// Solo son las OPCIONES que pinta el formulario. Todavía no hay envío,
// validación de servidor ni persistencia: cuando se implemente el flujo
// (Cliente → Formulario → Validación → Supabase → PQRSDF → Panel Admin →
// radicado → notificación), esos valores se leerán/escribirán desde acá
// para no repartir literales por el código.

// Tipos de documento: se reutiliza el catálogo del checkout
// (profiles.document_type / orders.recipient_document_type) y se le agrega
// TI — Tarjeta de identidad, necesaria en PQRSDF pero no en una compra. El
// formulario de contacto aún no escribe en esas tablas, así que no está
// atado a ese CHECK; el día que lo esté, TI debe existir también en la BD.
export const CONTACT_DOCUMENT_TYPE_OPTIONS: { value: string; label: string }[] = [
  DOCUMENT_TYPE_OPTIONS[0], // CC — Cédula de ciudadanía
  { value: 'TI', label: 'Tarjeta de identidad' },
  ...DOCUMENT_TYPE_OPTIONS.slice(1), // CE, NIT, PPT, PA (Pasaporte)
]

// Tipo de caso: por ahora solo PQRSDF. Estructura de lista para poder
// añadir más adelante otros tipos sin tocar el componente.
export const CONTACT_CASE_TYPE_OPTIONS: { value: string; label: string }[] = [
  { value: 'PQRSDF', label: 'PQRSDF' },
]

// Motivos del caso — textos EXACTOS definidos por el negocio, en este
// orden. No reformular al editarlos.
export const CONTACT_REASON_OPTIONS: string[] = [
  'Cambio de dirección',
  'Cambio de talla',
  'Cambio de color',
  'Garantía/Calidad',
  'Retracto compra',
  'Pedido incompleto',
  'Recibí producto equivocado',
  'Guía no localizada',
  'Descuento no aplicado',
  'Quiero cancelar mi pedido',
  'No compré y me llegó un pedido',
  'Habeas data - eliminar datos cliente',
  'Atención al Usuario - Amabilidad y Respeto',
  'Atención al Usuario - Desconocimiento información',
  'Otro',
]
