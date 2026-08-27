// ============================================================
// Segmentos de "Enviar Correos" (Admin -> Clientes -> Acciones)
// ============================================================
// SEPARACIÓN DELIBERADA:
//
//   SEGMENTACIÓN (esto)                ENVÍO (todavía NO existe)
//   ------------------                 ------------------------
//   Admin -> Clientes decide QUÉ       MailerLite manejará las
//   segmentos procesar:               automatizaciones de correo.
//     - abandoned_cart                No implementado en esta fase:
//     - purchased_no_account          NO se llama a MailerLite ni a
//                                     Resend, NO se crean campañas, NO
//                                     se agregan suscriptores, NO se
//                                     dispara ninguna automatización, NO
//                                     se toca newsletter_subscribers.
//
// FUTURA INTEGRACIÓN (cuando exista):
//   abandoned_cart       -> grupo / trigger MailerLite -> automatización
//   purchased_no_account -> grupo / trigger MailerLite -> automatización
//   La forma exacta (grupo, campo, trigger) NO se asume hasta que las
//   automatizaciones estén configuradas en MailerLite. Agregar un segmento
//   nuevo = agregar una entrada acá (el type y los labels se derivan de la
//   tupla, así que el resto compila solo mientras se cubran los casos).
//
// Por ahora la Server Action (queueCustomerEmailAction) valida permisos y
// segmentos y responde { queued: false } sin efectos secundarios.
// ============================================================

export const CUSTOMER_EMAIL_SEGMENT_KEYS = ['abandoned_cart', 'purchased_no_account'] as const

export type CustomerEmailSegmentKey = (typeof CUSTOMER_EMAIL_SEGMENT_KEYS)[number]

export const CUSTOMER_EMAIL_SEGMENT_LABELS: Record<CustomerEmailSegmentKey, string> = {
  abandoned_cart: 'Carrito abandonado',
  purchased_no_account: 'Finalizaron compra, pero no son autenticados ni suscritos al Newsletter',
}

export function isCustomerEmailSegmentKey(value: unknown): value is CustomerEmailSegmentKey {
  return typeof value === 'string' && (CUSTOMER_EMAIL_SEGMENT_KEYS as readonly string[]).includes(value)
}

// Mensaje único (lo usan la Server Action y la confirmación de la UI) para
// dejar claro que la infraestructura está lista pero los correos no se
// envían todavía.
export const EMAILS_NOT_ENABLED_MESSAGE =
  'La infraestructura de envío está preparada, pero los correos todavía no están habilitados.'
