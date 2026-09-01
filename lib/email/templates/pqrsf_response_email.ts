import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type PqrsfResponseEmailData = {
  radicado: string
  // Etiqueta legible del tipo de caso, ya resuelta por el llamador
  // (ej. "Reclamo") — nunca el slug crudo.
  caseTypeLabel: string
  subject: string
  // Texto que el administrador redactó y que se envía tal cual al cliente.
  responseMessage: string
}

export type { RenderedEmail }

// Correo al cliente con la RESPUESTA a su PQRSF. Reutiliza el layout
// compartido de Madcarmo (renderEmailLayout) — misma identidad visual que el
// resto de correos. El estado de la PQRSF pasa a "Respondida" al enviarlo
// (ver respond_pqrsf).
export function renderPqrsfResponseEmail({
  radicado,
  caseTypeLabel,
  subject,
  responseMessage,
}: PqrsfResponseEmailData): RenderedEmail {
  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Respondimos tu solicitud</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Nuestro equipo revisó tu solicitud <strong>${escapeHtml(radicado)}</strong> y esta es la respuesta:
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="border:1px solid #e5e5e5; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:16px 20px;">
          <p style="margin:0 0 6px; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Respuesta de Madcarmo</p>
          <p style="margin:0; font-size:14px; line-height:1.6; color:#374151; white-space:pre-line;">${escapeHtml(responseMessage)}</p>
        </td>
      </tr>
    </table>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="margin-bottom:20px;">
      <tr>
        <td style="padding:4px 0; font-size:13px; color:#6b7280; width:120px; vertical-align:top;">Radicado</td>
        <td style="padding:4px 0; font-size:13px; color:#000000;">${escapeHtml(radicado)}</td>
      </tr>
      <tr>
        <td style="padding:4px 0; font-size:13px; color:#6b7280; vertical-align:top;">Tipo de caso</td>
        <td style="padding:4px 0; font-size:13px; color:#000000;">${escapeHtml(caseTypeLabel)}</td>
      </tr>
      <tr>
        <td style="padding:4px 0; font-size:13px; color:#6b7280; vertical-align:top;">Asunto</td>
        <td style="padding:4px 0; font-size:13px; color:#000000;">${escapeHtml(subject)}</td>
      </tr>
    </table>

    <p style="margin:0; font-size:13px; line-height:1.6; color:#6b7280;">
      Si tienes dudas adicionales, respóndenos a este correo o escríbenos por los canales de atención
      de Madcarmo citando tu número de radicado.
    </p>
  `

  return {
    subject: `Respuesta a tu solicitud ${radicado} — Madcarmo`,
    html: renderEmailLayout({
      title: `Respuesta a la solicitud ${radicado}`,
      previewText: `Tenemos una respuesta para tu solicitud ${radicado}.`,
      bodyHtml,
    }),
  }
}
