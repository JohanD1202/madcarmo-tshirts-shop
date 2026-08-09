import type { OrderNotificationData, OrderNotificationItem } from '@/types/database'
import { sendEmail, type SendResult } from './resend_client'
import { renderOrderConfirmationEmail } from './templates/order_confirmation_email'
import { renderAdminNewOrderEmail } from './templates/admin_new_order_email'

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
