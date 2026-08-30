import { renderButton, renderEmailLayout, renderSummaryRow, type RenderedEmail } from './layout'

// Notificación a administradores cuando entra una PQRSF nueva (FASE 16).
// Espejo de admin_new_order_email.ts: mismo layout, misma tabla de resumen,
// mismo botón. Incluye lo necesario para decidir si actuar sin entrar al
// panel, y un botón "Ver PQRSF" que abre el DETALLE específico
// (/admin/pqrsf/[id]) — no la lista. El panel sigue protegido por proxy.ts +
// requireAdmin(): un no-admin que abra el enlace no entra (FASE 17).
export type AdminNewPqrsfEmailData = {
  id: string
  radicado: string
  fullName: string
  caseTypeLabel: string
  reason: string
  subject: string
  // "DD Mmm YYYY · HH:MM", ya formateada por el llamador.
  createdAtLabel: string
}

export function renderAdminNewPqrsfEmail({
  id,
  radicado,
  fullName,
  caseTypeLabel,
  reason,
  subject,
  createdAtLabel,
}: AdminNewPqrsfEmailData): RenderedEmail {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  const adminPqrsfUrl = `${siteUrl}/admin/pqrsf/${id}`

  const infoRows = [
    renderSummaryRow('Radicado', radicado, true),
    renderSummaryRow('Cliente', fullName || 'Sin nombre'),
    renderSummaryRow('Tipo de caso', caseTypeLabel),
    renderSummaryRow('Motivo', reason),
    renderSummaryRow('Asunto', subject),
    renderSummaryRow('Fecha de creación', createdAtLabel),
  ].join('')

  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Nueva PQRSF recibida</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      Se registró una nueva solicitud en el Centro de PQRSF. Aquí el detalle:
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:16px 20px;">
          <table role="presentation" width="100%" cellPadding="0" cellSpacing="0">${infoRows}</table>
        </td>
      </tr>
    </table>

    <div style="margin-top:24px;">
      ${renderButton(adminPqrsfUrl, 'Ver PQRSF')}
    </div>
  `

  return {
    subject: `Nueva PQRSF ${radicado} — Madcarmo`,
    html: renderEmailLayout({
      title: `Nueva PQRSF ${radicado}`,
      previewText: `${fullName || 'Un cliente'} radicó una ${caseTypeLabel.toLowerCase()}.`,
      bodyHtml,
    }),
  }
}
