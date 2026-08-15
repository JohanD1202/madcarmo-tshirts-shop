import type { OrderStatusChangeEmailData } from '@/types/database'
import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type OrderCancelledEmailData = {
  order: OrderStatusChangeEmailData
}

// Correo al cancelar un pedido (ver requisito 10) — alcanzable desde
// Confirmado/Empacado/Enviado. Sin motivo de cancelación: el sistema no
// registra ninguno hoy (orders no tiene esa columna), así que no se inventa
// uno (ver requisito "no añadir una razón de cancelación nueva salvo que
// sea estrictamente necesario").
export function renderOrderCancelledEmail({ order }: OrderCancelledEmailData): RenderedEmail {
  const firstName = (order.customer_name ?? '').split(' ')[0] || 'Hola'

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Lo lamentamos, ${escapeHtml(firstName)}</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Tu pedido <strong>${escapeHtml(order.reference)}</strong> ha sido cancelado. Lamentamos mucho los
      inconvenientes que esto pueda causarte.
    </p>
    <p style="margin:0; font-size:14px; line-height:1.6; color:#374151;">
      Si tienes alguna pregunta sobre esta cancelación, escríbenos a
      <a href="mailto:madcarmo.col@gmail.com" style="color:#000000; font-weight:600;">madcarmo.col@gmail.com</a> y
      con gusto te ayudamos.
    </p>
  `

  return {
    subject: `Tu pedido ${order.reference} fue cancelado — Madcarmo`,
    html: renderEmailLayout({
      title: `Pedido ${order.reference} cancelado`,
      previewText: `Tu pedido ${order.reference} ha sido cancelado.`,
      bodyHtml,
    }),
  }
}
