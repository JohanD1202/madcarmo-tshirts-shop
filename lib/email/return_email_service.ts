import { sendEmail, type SendResult } from './resend_client'
import {
  renderReturnConfirmationEmail,
  type ReturnConfirmationEmailData,
} from './templates/return_confirmation_email'

// Mismo patrón que pqrsf_email_service.ts / order_email_service.ts: la
// plantilla arma subject+html, este servicio solo la conecta con sendEmail.
// Las credenciales de Resend viven exclusivamente en el servidor.
export async function sendReturnConfirmationEmail(
  to: string,
  data: ReturnConfirmationEmailData
): Promise<SendResult> {
  const { subject, html } = renderReturnConfirmationEmail(data)
  return sendEmail(to, subject, html)
}
