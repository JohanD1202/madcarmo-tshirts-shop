import { escapeHtml, renderEmailLayout, type RenderedEmail } from './layout'

export type { RenderedEmail }

// Correo compartido por los flujos de código de 6 dígitos (Definir
// contraseña, Olvidé mi contraseña, Registro y Cambiar Correo — ver
// lib/services/account_verification_service.ts): comunica el código y su
// vencimiento, sin exponer la contraseña ni ningún otro dato sensible.
// `introText` es lo único que cambia entre flujos; el default reproduce
// exactamente el texto original de "Definir contraseña" para no alterar
// los correos de set_password/account_recovery que ya dependían de él.
export function renderVerificationCodeEmail(
  code: string,
  expirationMinutes: number,
  introText: string = 'Usa este código para definir la contraseña de tu cuenta en Madcarmo.'
): RenderedEmail {
  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Tu código de verificación</h1>
    <p style="margin:0 0 20px; font-size:14px; line-height:1.6; color:#374151;">
      ${escapeHtml(introText)}
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="background-color:#f9fafb; border-radius:8px; margin-bottom:20px;">
      <tr>
        <td style="padding:20px; text-align:center;">
          <p style="margin:0 0 8px; font-size:12px; color:#6b7280; text-transform:uppercase; letter-spacing:0.05em;">Tu código de verificación es:</p>
          <p style="margin:0; font-size:32px; font-weight:700; color:#000000; letter-spacing:0.3em;">${escapeHtml(code)}</p>
        </td>
      </tr>
    </table>

    <p style="margin:0; font-size:13px; line-height:1.6; color:#6b7280;">
      Este código vence en ${expirationMinutes} minutos y solo puede usarse una vez. Si tú no solicitaste este código, puedes ignorar este correo.
    </p>
  `

  return {
    subject: 'Tu código de verificación - Madcarmo',
    html: renderEmailLayout({
      title: 'Tu código de verificación',
      previewText: `Tu código de verificación es ${code}`,
      bodyHtml,
    }),
  }
}
