import { createAdminClient } from '@/lib/supabase/admin'
import { sendAdminNewPqrsfEmail } from '@/lib/email/pqrsf_email_service'
import { PQRSF_CASE_TYPE_LABELS } from '@/lib/pqrsf/pqrsf_constants'
import { formatOrderDate, formatOrderTime } from '@/lib/utils/format_date'
import type { PqrsfCaseType } from '@/types/database'

const PQRSF_NOTIFICATION_COLUMNS = 'id, radicado, full_name, case_type, reason, subject, created_at'

// Notifica a TODOS los administradores de Madcarmo cuando entra una PQRSF
// nueva (FASE 16). Espejo de sendOrderCreatedNotifications: usa el cliente
// service_role (lib/supabase/admin.ts) porque (a) lee la fila de pqrsf
// saltándose RLS y (b) llama get_admin_emails, una RPC otorgada únicamente a
// service_role — los correos de administradores NO se hardcodean, salen de
// profiles.role = 'admin'.
//
// Best-effort: cualquier fallo (fila no encontrada, Resend caído, un correo
// individual que rebota) se registra y se traga. NUNCA lanza — el llamador
// (submitPqrsfAction) ya devolvió el radicado al cliente y esta notificación
// no puede hacer "desaparecer" una PQRSF correctamente guardada.
export async function sendPqrsfCreatedAdminNotifications(pqrsfId: string): Promise<void> {
  try {
    const admin = createAdminClient()

    const [{ data: pqrsf, error: pqrsfError }, { data: adminEmails, error: adminEmailsError }] =
      await Promise.all([
        admin.from('pqrsf').select(PQRSF_NOTIFICATION_COLUMNS).eq('id', pqrsfId).maybeSingle(),
        admin.rpc('get_admin_emails'),
      ])

    if (pqrsfError || !pqrsf) {
      console.error(
        `PQRSF ${pqrsfId}: no se pudo cargar la solicitud para notificar a administradores:`,
        pqrsfError ?? 'no encontrada'
      )
      return
    }
    if (adminEmailsError) {
      console.error(
        `PQRSF ${pqrsfId}: no se pudieron cargar los correos de administradores:`,
        adminEmailsError
      )
      return
    }

    const row = pqrsf as {
      id: string
      radicado: string
      full_name: string
      case_type: PqrsfCaseType
      reason: string
      subject: string
      created_at: string
    }

    const recipients = ((adminEmails ?? []) as { email: string }[]).map((r) => r.email).filter(Boolean)
    if (recipients.length === 0) {
      console.error(`PQRSF ${row.radicado}: no hay administradores con correo para notificar`)
      return
    }

    const data = {
      id: row.id,
      radicado: row.radicado,
      fullName: row.full_name,
      caseTypeLabel: PQRSF_CASE_TYPE_LABELS[row.case_type] ?? row.case_type,
      reason: row.reason,
      subject: row.subject,
      createdAtLabel: `${formatOrderDate(row.created_at)} · ${formatOrderTime(row.created_at)}`,
    }

    const results = await Promise.allSettled(
      recipients.map((email) =>
        sendAdminNewPqrsfEmail(email, data).then((result) => {
          if (!result.ok) {
            console.error(`PQRSF ${row.radicado}: fallo notificando al admin ${email}:`, result.error)
          }
        })
      )
    )

    for (const result of results) {
      if (result.status === 'rejected') {
        console.error(`PQRSF ${row.radicado}: excepción notificando a un admin:`, result.reason)
      }
    }
  } catch (err) {
    console.error(`PQRSF ${pqrsfId}: excepción al notificar a administradores:`, err)
  }
}
