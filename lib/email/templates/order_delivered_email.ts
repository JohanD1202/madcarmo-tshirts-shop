import type { OrderStatusChangeEmailData } from '@/types/database'
import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type OrderDeliveredEmailData = {
  order: OrderStatusChangeEmailData
}

// Correo de cierre de compra al pasar Enviado -> Entregado (ver requisito
// 9): agradecimiento, invitación a contar su experiencia, y
// madcarmo.col@gmail.com como correo de contacto humano — nunca
// pedidos@madcarmo.com (ese sigue siendo solo el remitente transaccional).
// El Reply-To real se fija al enviar (ver
// sendOrderStatusChangeNotification), no acá; este texto es la parte
// visible de ese mismo contacto.
export function renderOrderDeliveredEmail({ order }: OrderDeliveredEmailData): RenderedEmail {
  const firstName = (order.customer_name ?? '').split(' ')[0] || 'Hola'

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">¡Gracias por tu compra en Madcarmo, ${escapeHtml(firstName)}!</h1>
    <p style="margin:0 0 16px; font-size:14px; line-height:1.6; color:#374151;">
      Tu pedido <strong>${escapeHtml(order.reference)}</strong> ya fue entregado. Esperamos que lo disfrutes tanto
      como nosotros disfrutamos hacerlo llegar hasta ti.
    </p>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Nos encantaría saber cómo te fue: qué te pareció la calidad, el tiempo de entrega y tu experiencia de compra
      en general. Tu opinión nos ayuda a seguir mejorando.
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:8px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Cuéntanos tu experiencia</p>
          <p style="margin:4px 0 0; font-size:14px; color:#000000;">
            Escríbenos a <a href="mailto:madcarmo.col@gmail.com" style="color:#000000; font-weight:600;">madcarmo.col@gmail.com</a>
          </p>
        </td>
      </tr>
    </table>
  `

  return {
    subject: `¡Gracias por tu compra! Pedido ${order.reference} entregado — Madcarmo`,
    html: renderEmailLayout({
      title: `Pedido ${order.reference} entregado`,
      previewText: `¡Gracias por tu compra en Madcarmo! Cuéntanos cómo te fue con tu pedido ${order.reference}.`,
      bodyHtml,
    }),
  }
}
