import { sendEmail, type SendResult } from './resend_client'
import {
  renderReturnConfirmationEmail,
  type ReturnConfirmationEmailData,
} from './templates/return_confirmation_email'
import {
  renderReturnStatusUpdateEmail,
  type ReturnStatusUpdateEmailData,
} from './templates/return_status_update_email'
import {
  renderAdminNewReturnEmail,
  type AdminNewReturnEmailData,
} from './templates/admin_new_return_email'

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

// Correo al CLIENTE por un cambio de estado de la devolución (En tránsito /
// Recibida / Aceptada y reembolsada / Rechazada — nunca 'cerrada'; los demás
// estados solo se renderizan para devoluciones históricas). Un único
// renderer parametrizado.
export async function sendReturnStatusUpdateEmail(
  to: string,
  data: ReturnStatusUpdateEmailData
): Promise<SendResult> {
  const { subject, html } = renderReturnStatusUpdateEmail(data)
  return sendEmail(to, subject, html)
}

// Notificación a UN administrador de que entró una devolución nueva
// (requisito 4). El orquestador
// (lib/notifications/return_notifications_service.ts) la llama una vez por
// cada correo de get_admin_emails.
export async function sendAdminNewReturnEmail(
  to: string,
  data: AdminNewReturnEmailData
): Promise<SendResult> {
  const { subject, html } = renderAdminNewReturnEmail(data)
  return sendEmail(to, subject, html)
}
