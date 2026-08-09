import { sendEmail, type SendResult } from './resend_client'
import { renderVerificationCodeEmail } from './templates/verification_code_email'
import { CODE_EXPIRATION_MINUTES } from '@/lib/services/account_verification_service'

// Mismo patrón que order_email_service.ts: la plantilla arma subject+html,
// este servicio solo la conecta con sendEmail (lib/email/resend_client.ts).
export async function sendPasswordVerificationCodeEmail(to: string, code: string): Promise<SendResult> {
  const { subject, html } = renderVerificationCodeEmail(code, CODE_EXPIRATION_MINUTES)
  return sendEmail(to, subject, html)
}
