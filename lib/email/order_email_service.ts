import type { OrderNotificationData, OrderNotificationItem, OrderStatusChangeEmailData } from '@/types/database'
import { sendEmail, type SendResult, type EmailAttachment } from './resend_client'
import { renderOrderConfirmationEmail } from './templates/order_confirmation_email'
import { renderAdminNewOrderEmail } from './templates/admin_new_order_email'
import { renderOrderPackedEmail, ORDER_PACKED_PHOTO_CONTENT_ID } from './templates/order_packed_email'
import { renderOrderShippedEmail } from './templates/order_shipped_email'
import { renderOrderDeliveredEmail } from './templates/order_delivered_email'
import { renderOrderCancelledEmail } from './templates/order_cancelled_email'

// Correo humano de contacto para el correo de Entregado/Cancelado (ver
// requisito "NO utilizar pedidos@madcarmo.com como correo de contacto
// humano"). Constante, no variable de entorno: a diferencia de
// RESEND_FROM_EMAIL (remitente técnico, configurable porque depende del
// dominio verificado en Resend), esta es una dirección de negocio fija
// pedida explícitamente en el requisito, no una credencial de infraestructura.
const CONTACT_REPLY_TO = 'madcarmo.col@gmail.com'

// Centraliza el envío de correos de pedido (ver requisito "Centralizar la
// lógica de envío en un servicio reutilizable") para que agregar un futuro
// correo transaccional (ej. cambio de estado del pedido) sea agregar una
// función acá, no repetir la llamada a Resend. Cada función devuelve el
// resultado en vez de lanzar: quien orquesta el envío
// (order_notifications_service.ts) decide qué hacer con un fallo individual
// sin que un correo roto tumbe al resto.
export async function sendOrderConfirmationEmail(
  to: string,
  data: { order: OrderNotificationData; items: OrderNotificationItem[] }
): Promise<SendResult> {
  const { subject, html } = renderOrderConfirmationEmail(data)
  return sendEmail(to, subject, html)
}

export async function sendAdminNewOrderEmail(
  to: string,
  data: { order: OrderNotificationData; items: OrderNotificationItem[] }
): Promise<SendResult> {
  const { subject, html } = renderAdminNewOrderEmail(data)
  return sendEmail(to, subject, html)
}

// photo: Buffer en memoria del archivo que el admin adjuntó al marcar
// Empacado (ver requisito 5) — opcional, nunca se persiste en ningún lado
// (ni acá ni en la llamada que lo produce, ver
// sendOrderStatusChangeNotification). contentId fijo (ORDER_PACKED_PHOTO_CONTENT_ID)
// para que la plantilla la referencie inline con `cid:`.
export async function sendOrderPackedEmail(
  to: string,
  order: OrderStatusChangeEmailData,
  photo?: { buffer: Buffer; contentType: string }
): Promise<SendResult> {
  const { subject, html } = renderOrderPackedEmail({ order, hasPhoto: !!photo })
  const attachments: EmailAttachment[] | undefined = photo
    ? [{ filename: 'pedido-empacado.jpg', content: photo.buffer, contentType: photo.contentType, contentId: ORDER_PACKED_PHOTO_CONTENT_ID }]
    : undefined
  return sendEmail(to, subject, html, { attachments })
}

export async function sendOrderShippedEmail(to: string, order: OrderStatusChangeEmailData): Promise<SendResult> {
  const { subject, html } = renderOrderShippedEmail({ order })
  return sendEmail(to, subject, html)
}

export async function sendOrderDeliveredEmail(to: string, order: OrderStatusChangeEmailData): Promise<SendResult> {
  const { subject, html } = renderOrderDeliveredEmail({ order })
  return sendEmail(to, subject, html, { replyTo: CONTACT_REPLY_TO })
}

export async function sendOrderCancelledEmail(to: string, order: OrderStatusChangeEmailData): Promise<SendResult> {
  const { subject, html } = renderOrderCancelledEmail({ order })
  return sendEmail(to, subject, html, { replyTo: CONTACT_REPLY_TO })
}
