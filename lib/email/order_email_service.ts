import type { OrderNotificationData, OrderNotificationItem } from '@/types/database'
import { getEmailFrom, getResendClient } from './resend_client'
import { renderOrderConfirmationEmail } from './templates/order_confirmation_email'
import { renderAdminNewOrderEmail } from './templates/admin_new_order_email'

// Único punto de contacto con el SDK de Resend para correos de pedido:
// centraliza el envío (ver requisito "Centralizar la lógica de envío en un
// servicio reutilizable") para que agregar un futuro correo transaccional
// (ej. cambio de estado del pedido) sea agregar una función acá, no repetir
// la llamada a Resend en cada lugar del código que la necesite. Cada
// función devuelve el resultado en vez de lanzar: quien orquesta el envío
// (order_notifications_service.ts) decide qué hacer con un fallo individual
// sin que un correo roto tumbe al resto.
type SendResult = { ok: true } | { ok: false; error: string }

export async function sendOrderConfirmationEmail(
  to: string,
  data: { order: OrderNotificationData; items: OrderNotificationItem[] }
): Promise<SendResult> {
  const { subject, html } = renderOrderConfirmationEmail(data)
  return send(to, subject, html)
}

export async function sendAdminNewOrderEmail(
  to: string,
  data: { order: OrderNotificationData; items: OrderNotificationItem[] }
): Promise<SendResult> {
  const { subject, html } = renderAdminNewOrderEmail(data)
  return send(to, subject, html)
}

async function send(to: string, subject: string, html: string): Promise<SendResult> {
  const { error } = await getResendClient().emails.send({
    from: getEmailFrom(),
    to,
    subject,
    html,
  })

  if (error) return { ok: false, error: error.message }
  return { ok: true }
}
