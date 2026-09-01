import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type PqrsfConfirmationEmailData = {
  radicado: string
  // Etiqueta legible del tipo de caso, ya resuelta por el llamador
  // (ej. "Reclamo") — nunca el slug crudo.
  caseTypeLabel: string
  reason: string
  subject: string
}

export type { RenderedEmail }

// Correo al solicitante confirmando que su PQRSF quedó registrada, con el
// número de radicado. Reutiliza el layout compartido de Madcarmo
// (renderEmailLayout) — misma identidad visual que los correos de pedido.
export function renderPqrsfConfirmationEmail({
  radicado,
  caseTypeLabel,
  reason,
  subject,
}: PqrsfConfirmationEmailData): RenderedEmail {
  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Hemos recibido tu solicitud</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Tu solicitud ha sido recibida correctamente y será gestionada por nuestro equipo.
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Número de radicado</p>
          <p style="margin:4px 0 0; font-size:18px; font-weight:600; color:#000000;">${escapeHtml(radicado)}</p>
        </td>
      </tr>
    </table>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="margin-bottom:20px;">
      <tr>
        <td style="padding:4px 0; font-size:13px; color:#6b7280; width:120px; vertical-align:top;">Tipo de caso</td>
        <td style="padding:4px 0; font-size:13px; color:#000000;">${escapeHtml(caseTypeLabel)}</td>
      </tr>
      <tr>
        <td style="padding:4px 0; font-size:13px; color:#6b7280; vertical-align:top;">Motivo</td>
        <td style="padding:4px 0; font-size:13px; color:#000000;">${escapeHtml(reason)}</td>
      </tr>
      <tr>
        <td style="padding:4px 0; font-size:13px; color:#6b7280; vertical-align:top;">Asunto</td>
        <td style="padding:4px 0; font-size:13px; color:#000000;">${escapeHtml(subject)}</td>
      </tr>
    </table>

    <p style="margin:0; font-size:13px; line-height:1.6; color:#6b7280;">
      Conserva este número de radicado para futuras consultas sobre tu solicitud.
    </p>
  `

  return {
    subject: `Recibimos tu solicitud ${radicado} — Madcarmo`,
    html: renderEmailLayout({
      title: `Solicitud ${radicado} recibida`,
      previewText: `Tu solicitud fue recibida. Radicado ${radicado}.`,
      bodyHtml,
    }),
  }
}
