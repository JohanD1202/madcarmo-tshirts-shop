import {
  escapeHtml,
  renderButton,
  renderEmailLayout,
  renderItemsTable,
  renderSummaryRow,
  type RenderedEmail,
} from './layout'
import { formatMoney } from '@/lib/utils/format_money'
import { RETURN_REASON_LABELS } from '@/lib/returns/return_constants'
import type { ReturnReason } from '@/types/database'
import type { ReturnEmailItem } from './return_status_update_email'

// Notificación a administradores cuando entra una devolución nueva
// (requisito 4). Espejo de admin_new_pqrsf_email.ts / admin_new_order_email.ts:
// mismo layout, misma tabla de resumen, misma tabla de productos y mismo
// botón que abre el DETALLE (/admin/devoluciones/[id]).
export type AdminNewReturnEmailData = {
  id: string
  number: string
  orderReference: string | null
  customerName: string
  customerEmail: string
  customerPhone: string
  // "DD Mmm YYYY · HH:MM", ya formateada por el llamador.
  createdAtLabel: string
  pickupAddress: string
  pickupCity: string
  pickupDepartment: string
  pickupNotes: string
  items: ReturnEmailItem[]
}

export function renderAdminNewReturnEmail({
  id,
  number,
  orderReference,
  customerName,
  customerEmail,
  customerPhone,
  createdAtLabel,
  pickupAddress,
  pickupCity,
  pickupDepartment,
  pickupNotes,
  items,
}: AdminNewReturnEmailData): RenderedEmail {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const adminReturnUrl = `${siteUrl}/admin/devoluciones/${id}`

  const reasonSummary = items
    .filter((it) => it.reason)
    .map((it) => RETURN_REASON_LABELS[it.reason as ReturnReason] ?? String(it.reason))
    .filter((label, index, all) => all.indexOf(label) === index)
    .join(', ')

  const infoRows = [
    renderSummaryRow('Número de devolución', number, true),
    renderSummaryRow('Pedido', orderReference ?? '—'),
    renderSummaryRow('Cliente', customerName || 'Sin nombre'),
    renderSummaryRow('Correo', customerEmail),
    renderSummaryRow('Teléfono', customerPhone || '—'),
    renderSummaryRow('Fecha de solicitud', createdAtLabel),
    renderSummaryRow('Productos', String(items.length)),
    reasonSummary ? renderSummaryRow('Motivos', reasonSummary) : '',
    renderSummaryRow('Recogida', `${pickupAddress}, ${pickupCity}, ${pickupDepartment}`),
  ].join('')

  const perItemReasons = items
    .filter((it) => it.reason)
    .map(
      (it) =>
        `<li style="margin:2px 0;">${escapeHtml(it.product_name ?? 'Producto')} × ${it.quantity}: ${escapeHtml(
          RETURN_REASON_LABELS[it.reason as ReturnReason] ?? String(it.reason)
        )}${it.reason_detail ? ` — ${escapeHtml(it.reason_detail)}` : ''}</li>`
    )
    .join('')

  const notesBlock = pickupNotes.trim()
    ? `<table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="border:1px solid #e5e5e5; border-radius:8px; margin-bottom:20px;">
        <tr><td style="padding:16px 20px;">
          <p style="margin:0 0 6px; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Notas de recogida del cliente</p>
          <p style="margin:0; font-size:14px; line-height:1.6; color:#374151; white-space:pre-line;">${escapeHtml(pickupNotes.trim())}</p>
        </td></tr>
      </table>`
    : ''

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Nueva solicitud de devolución</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Un cliente registró una nueva devolución desde "Mi Cuenta". Aquí el detalle:
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr><td style="padding:16px 20px;">
        <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">${infoRows}</table>
      </td></tr>
    </table>

    <p style="margin:16px 0 4px; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Productos a devolver</p>
    ${renderItemsTable(items, formatMoney)}
    ${perItemReasons ? `<ul style="margin:0 0 20px; padding-left:18px; font-size:13px; line-height:1.6; color:#6b7280;">${perItemReasons}</ul>` : ''}

    ${notesBlock}

    <div style="margin-top:8px;">${renderButton(adminReturnUrl, 'Ver devolución')}</div>
  `

  return {
    subject: `Nueva devolución ${number} — Madcarmo`,
    html: renderEmailLayout({
      title: `Nueva devolución ${number}`,
      previewText: `${customerName || 'Un cliente'} solicitó una devolución del pedido ${orderReference ?? ''}.`,
      bodyHtml,
    }),
  }
}
