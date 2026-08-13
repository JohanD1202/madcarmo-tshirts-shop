import { sendEmail, type SendResult } from './resend_client'
import { renderNewsletterConfirmationEmail } from './templates/newsletter_confirmation_email'
import { getNewsletterUnsubscribeUrl } from '@/lib/services/newsletter_confirmation_service'

// Mismo patrón que account_email_service.ts/order_email_service.ts: la
// plantilla arma subject+html, este servicio solo la conecta con sendEmail
// (lib/email/resend_client.ts) — el mismo cliente/remitente de Resend que
// usa el resto de correos transaccionales de Madcarmo. Todo correo del
// Newsletter incluye su propio enlace "Desuscribirme" (ver
// getNewsletterUnsubscribeUrl), generado acá para que ningún llamador tenga
// que construirlo a mano.
export async function sendNewsletterConfirmationEmail(to: string, confirmUrl: string): Promise<SendResult> {
  const unsubscribeUrl = await getNewsletterUnsubscribeUrl(to)
  const { subject, html } = renderNewsletterConfirmationEmail(confirmUrl, unsubscribeUrl)
  return sendEmail(to, subject, html)
}
