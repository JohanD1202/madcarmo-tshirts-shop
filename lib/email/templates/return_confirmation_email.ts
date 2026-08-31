import { escapeHtml, renderButton, renderEmailLayout, renderItemsTable, type RenderedEmail } from './layout'
import { formatMoney } from '@/lib/utils/format_money'
import { RETURN_REASON_LABELS } from '@/lib/returns/return_constants'
import type { ReturnReason } from '@/types/database'
import type { ReturnEmailItem } from './return_status_update_email'

export type ReturnConfirmationEmailData = {
  id: string
  number: string
  orderReference: string | null
  // Mismas columnas resueltas que el resto del módulo (snapshot congelado +
  // composición de Combo en vivo) — se pasan a renderItemsTable, el MISMO
  // componente HTML de productos de los correos de pedido.
  items: ReturnEmailItem[]
}

export type { RenderedEmail }

// Correo al cliente confirmando que su solicitud de devolución quedó
// registrada, con el número DEV-MDC-... Reutiliza el layout compartido de
// Madcarmo y la tabla de productos con el mismo nivel de detalle que Admin →
// Pedidos (nombre + referencia + color + talla + "Incluye:" para Combos).
export function renderReturnConfirmationEmail({
  id,
  number,
  orderReference,
  items,
}: ReturnConfirmationEmailData): RenderedEmail {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const detailUrl = `${siteUrl}/mi-cuenta/devoluciones/${id}`

  const reasonsList = items
    .filter((it) => it.reason)
    .map(
      (it) =>
        `<li style="margin:2px 0;">${escapeHtml(it.product_name ?? 'Producto')} × ${it.quantity}: ${escapeHtml(
          RETURN_REASON_LABELS[it.reason as ReturnReason] ?? String(it.reason)
        )}${it.reason_detail ? ` — ${escapeHtml(it.reason_detail)}` : ''}</li>`
    )
    .join('')

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Recibimos tu solicitud de devolución</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Tu solicitud quedó registrada y será revisada por nuestro equipo. Te contactaremos para
      coordinar la recogida de los productos.
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Número de devolución</p>
          <p style="margin:4px 0 0; font-size:18px; font-weight:600; color:#000000;">${escapeHtml(number)}</p>
          ${
            orderReference
              ? `<p style="margin:8px 0 0; font-size:13px; color:#6b7280;">Pedido ${escapeHtml(orderReference)}</p>`
              : ''
          }
        </td>
      </tr>
    </table>

    <p style="margin:16px 0 4px; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Productos a devolver</p>
    ${renderItemsTable(items, formatMoney)}
    ${reasonsList ? `<ul style="margin:0 0 20px; padding-left:18px; font-size:13px; line-height:1.6; color:#6b7280;">${reasonsList}</ul>` : ''}

    <p style="margin:0 0 20px; font-size:13px; line-height:1.6; color:#6b7280;">
      Puedes consultar el estado de tu devolución desde "Mi Cuenta → Devoluciones". Conserva este
      número para futuras consultas.
    </p>

    <div style="margin-top:8px;">${renderButton(detailUrl, 'Ver mi devolución')}</div>
  `

  return {
    subject: `Recibimos tu solicitud de devolución ${number} — Madcarmo`,
    html: renderEmailLayout({
      title: `Devolución ${number} recibida`,
      previewText: `Tu solicitud de devolución fue recibida. Número ${number}.`,
      bodyHtml,
    }),
  }
}
