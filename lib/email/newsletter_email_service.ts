import { sendEmail, type SendResult } from './resend_client'
import { renderNewsletterConfirmationEmail } from './templates/newsletter_confirmation_email'

// Mismo patrón que account_email_service.ts/order_email_service.ts: la
// plantilla arma subject+html, este servicio solo la conecta con sendEmail
// (lib/email/resend_client.ts) — el mismo cliente/remitente de Resend que
// usa el resto de correos transaccionales de Madcarmo.
export async function sendNewsletterConfirmationEmail(to: string, confirmUrl: string): Promise<SendResult> {
  const { subject, html } = renderNewsletterConfirmationEmail(confirmUrl)
  return sendEmail(to, subject, html)
}
