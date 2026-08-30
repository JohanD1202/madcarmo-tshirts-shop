import { sendEmail, type SendResult } from './resend_client'
import {
  renderPqrsfConfirmationEmail,
  type PqrsfConfirmationEmailData,
} from './templates/pqrsf_confirmation_email'

// Mismo patrón que order_email_service.ts / account_email_service.ts: la
// plantilla arma subject+html, este servicio solo la conecta con sendEmail
// (lib/email/resend_client.ts). Las credenciales de Resend viven
// exclusivamente en el servidor (RESEND_API_KEY, ver resend_client.ts) —
// nunca se envía correo desde el cliente.
export async function sendPqrsfConfirmationEmail(
  to: string,
  data: PqrsfConfirmationEmailData
): Promise<SendResult> {
  const { subject, html } = renderPqrsfConfirmationEmail(data)
  return sendEmail(to, subject, html)
}
