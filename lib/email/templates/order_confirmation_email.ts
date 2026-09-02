import type { OrderNotificationData, OrderNotificationItem } from '@/types/database'
import { formatMoney } from '@/lib/utils/format_money'
import { escapeHtml, renderEmailLayout, renderItemsTable, renderSummaryRow, type RenderedEmail } from './layout'

export type OrderConfirmationEmailData = {
  order: OrderNotificationData
  items: OrderNotificationItem[]
}

export type { RenderedEmail }

// Correo al comprador: confirma que el pedido quedó registrado, con
// referencia y resumen de compra (ver requisito "Correo al comprador").
// Pago todavía no está integrado (ver PaymentMethodStep/CheckoutSuccess),
// así que el texto es honesto con el estado real: "pedido recibido /
// pendiente de pago", no "pago confirmado".
export function renderOrderConfirmationEmail({ order, items }: OrderConfirmationEmailData): RenderedEmail {
  const firstName = (order.customer_name ?? '').split(' ')[0] || 'Hola'

  const itemsTable = renderItemsTable(items, formatMoney)

  const summaryRows = [
    renderSummaryRow('Subtotal', formatMoney(order.subtotal)),
    ...(order.discount > 0 ? [renderSummaryRow('Descuento', `-${formatMoney(order.discount)}`)] : []),
    // Precio de envío real guardado en el pedido (orders.shipping_cost, ya
    // resuelto server-side en prepare_wompi_payment). Envío gratis -> "Gratis",
    // coherente con el estilo de texto plano del resto del resumen del correo.
    renderSummaryRow('Envío', order.shipping_cost > 0 ? formatMoney(order.shipping_cost) : 'Gratis'),
    renderSummaryRow('Total', formatMoney(order.total), true),
  ].join('')

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">¡Gracias por tu compra, ${escapeHtml(firstName)}!</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Recibimos tu pedido correctamente y ya comenzará a procesarse. Te contactaremos pronto para coordinar la entrega.
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Número de referencia</p>
          <p style="margin:4px 0 0; font-size:18px; font-weight:600; color:#000000;">${escapeHtml(order.reference)}</p>
        </td>
      </tr>
    </table>

    <h2 style="margin:0 0 4px; font-size:14px; color:#000000;">Resumen de tu compra</h2>
    ${itemsTable}
    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="margin-top:8px; border-top:1px solid #eee; padding-top:8px;">
      ${summaryRows}
    </table>

    <p style="margin:24px 0 0; font-size:13px; line-height:1.6; color:#6b7280;">
      Puedes hacer seguimiento a tu pedido en cualquier momento con tu referencia y documento del comprador desde
      <a href="${process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'}/rastrear-pedido" style="color:#000000;">nuestra página de rastreo</a>.
    </p>
  `

  return {
    subject: `Confirmamos tu pedido ${order.reference} — Madcarmo`,
    html: renderEmailLayout({
      title: `Pedido ${order.reference} confirmado`,
      previewText: `Tu pedido ${order.reference} fue recibido y comenzará a procesarse.`,
      bodyHtml,
    }),
  }
}
