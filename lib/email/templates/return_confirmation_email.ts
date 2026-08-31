import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type ReturnConfirmationEmailData = {
  number: string
  orderReference: string | null
  // Líneas resumidas, ya formateadas por el llamador.
  items: { name: string; quantity: number; reasonLabel: string }[]
}

export type { RenderedEmail }

// Correo al cliente confirmando que su solicitud de devolución quedó
// registrada, con el número DEV-MDC-... Reutiliza el layout compartido de
// Madcarmo (misma identidad visual que los correos de pedido / PQRSF).
export function renderReturnConfirmationEmail({
  number,
  orderReference,
  items,
}: ReturnConfirmationEmailData): RenderedEmail {
  const rowsHtml = items
    .map(
      (item) => `
      <tr>
        <td style="padding:4px 0; font-size:13px; color:#000000;">${escapeHtml(item.name)} × ${item.quantity}</td>
        <td style="padding:4px 0; font-size:13px; color:#6b7280; text-align:right;">${escapeHtml(item.reasonLabel)}</td>
      </tr>`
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

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="margin-bottom:20px;">
      ${rowsHtml}
    </table>

    <p style="margin:0; font-size:13px; line-height:1.6; color:#6b7280;">
      Puedes consultar el estado de tu devolución desde "Mi Cuenta → Devoluciones". Conserva este
      número para futuras consultas.
    </p>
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
