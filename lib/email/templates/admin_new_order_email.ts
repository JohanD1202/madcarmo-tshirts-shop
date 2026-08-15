import type { OrderNotificationData, OrderNotificationItem } from '@/types/database'
import { formatMoney } from '@/lib/utils/format_money'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import { renderButton, renderEmailLayout, renderItemsTable, renderSummaryRow, type RenderedEmail } from './layout'

export type AdminNewOrderEmailData = {
  order: OrderNotificationData
  items: OrderNotificationItem[]
}

// Correo a administradores: notifica un pedido nuevo con lo necesario para
// decidir si actuar sin entrar al panel (ver requisito "Correo a los
// administradores"). "Total pagado" del requisito se muestra como "Total"
// a secas: el pago todavía no está integrado (todo pedido nace 'confirmed'
// pero payment.status sigue 'pending'), así que el monto es el total del
// pedido, no un pago ya confirmado.
export function renderAdminNewOrderEmail({ order, items }: AdminNewOrderEmailData): RenderedEmail {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const adminOrderUrl = `${siteUrl}/admin/pedidos/${order.id}`

  const itemsTable = renderItemsTable(items, formatMoney)

  const infoRows = [
    renderSummaryRow('Referencia', order.reference, true),
    renderSummaryRow('Cliente', order.customer_name ?? 'Sin nombre'),
    renderSummaryRow('Correo', order.customer_email ?? 'Sin correo'),
    renderSummaryRow('Fecha', `${formatOrderDate(order.created_at)} · ${formatOrderTime(order.created_at)}`),
    renderSummaryRow('Total', formatMoney(order.total), true),
  ].join('')

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Nuevo pedido recibido</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Se registró un pedido nuevo en la tienda. Aquí el detalle:
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:16px 20px;">
          <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">${infoRows}</table>
        </td>
      </tr>
    </table>

    <h2 style="margin:0 0 4px; font-size:14px; color:#000000;">Productos</h2>
    ${itemsTable}

    <div style="margin-top:24px;">
      ${renderButton(adminOrderUrl, 'Ver pedido en el panel')}
    </div>
  `

  return {
    subject: `Nuevo pedido ${order.reference} — Madcarmo`,
    html: renderEmailLayout({
      title: `Nuevo pedido ${order.reference}`,
      previewText: `${order.customer_name ?? 'Un cliente'} hizo un pedido por ${formatMoney(order.total)}.`,
      bodyHtml,
    }),
  }
}
