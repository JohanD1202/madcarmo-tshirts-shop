import { escapeHtml, renderEmailLayout, renderButton, renderUnsubscribeFooter, type RenderedEmail } from './layout'

export type { RenderedEmail }

// Correo de confirmación de suscripción al Newsletter (Footer y Mi Cuenta
// comparten esta plantilla). A diferencia del resto de correos
// transaccionales de Madcarmo que usan código de 6 dígitos, este contiene
// un botón/enlace de confirmación de un solo clic (ver
// lib/services/newsletter_confirmation_service.ts) — nunca un código.
// unsubscribeUrl siempre se incluye (ver requisito "todos los correos del
// Newsletter deben incluir Desuscribirme"), incluso en este primer correo:
// alguien puede solicitar la suscripción por error y debe poder optar por
// no recibir más sin necesidad de confirmar primero.
export function renderNewsletterConfirmationEmail(confirmUrl: string, unsubscribeUrl: string): RenderedEmail {
  const bodyHtml = `
    <h1 style="margin:0 0 8px; font-size:20px; color:#000000;">Confirma tu suscripción a Madcarmo</h1>
    <p style="margin:0 0 24px; font-size:14px; line-height:1.6; color:#374151;">
      Haz clic en el siguiente botón para confirmar que quieres recibir nuestro Newsletter con promociones y novedades.
    </p>

    <table role="presentation" width="100%" cellPadding="0" cellSpacing="0" style="margin-bottom:24px;">
      <tr>
        <td align="center">
          ${renderButton(confirmUrl, 'CONFIRMAR MI SUSCRIPCIÓN')}
        </td>
      </tr>
    </table>

    <p style="margin:0 0 8px; font-size:13px; line-height:1.6; color:#6b7280;">
      Si el botón no funciona, copia y pega este enlace en tu navegador:
    </p>
    <p style="margin:0 0 20px; font-size:12px; line-height:1.6; word-break:break-all;">
      <a href="${confirmUrl}" style="color:#000000;">${escapeHtml(confirmUrl)}</a>
    </p>

    <p style="margin:0; font-size:13px; line-height:1.6; color:#6b7280;">
      Este enlace vence en 1 hora y solo puede usarse una vez. Si tú no solicitaste suscribirte a nuestro Newsletter, puedes ignorar este correo.
    </p>

    ${renderUnsubscribeFooter(unsubscribeUrl)}
  `

  return {
    subject: 'Confirma tu suscripción al Newsletter - Madcarmo',
    html: renderEmailLayout({
      title: 'Confirma tu suscripción al Newsletter',
      previewText: 'Confirma tu suscripción al Newsletter de Madcarmo con un clic.',
      bodyHtml,
    }),
  }
}
