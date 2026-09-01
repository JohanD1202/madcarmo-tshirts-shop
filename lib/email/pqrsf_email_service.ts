import { sendEmail, type SendResult } from './resend_client'
import {
  renderPqrsfConfirmationEmail,
  type PqrsfConfirmationEmailData,
} from './templates/pqrsf_confirmation_email'
import {
  renderPqrsfResponseEmail,
  type PqrsfResponseEmailData,
} from './templates/pqrsf_response_email'
import {
  renderAdminNewPqrsfEmail,
  type AdminNewPqrsfEmailData,
} from './templates/admin_new_pqrsf_email'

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

// Correo al cliente con la respuesta a su PQRSF (lo dispara respondPqrsfAction
// después de que respond_pqrsf ya persistió la respuesta y movió el estado).
export async function sendPqrsfResponseEmail(
  to: string,
  data: PqrsfResponseEmailData
): Promise<SendResult> {
  const { subject, html } = renderPqrsfResponseEmail(data)
  return sendEmail(to, subject, html)
}

// Notificación a UN administrador de que entró una PQRSF nueva (FASE 16). El
// orquestador (lib/notifications/pqrsf_notifications_service.ts) la llama una
// vez por cada correo de get_admin_emails.
export async function sendAdminNewPqrsfEmail(
  to: string,
  data: AdminNewPqrsfEmailData
): Promise<SendResult> {
  const { subject, html } = renderAdminNewPqrsfEmail(data)
  return sendEmail(to, subject, html)
}
