'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth/require_admin'
import { createPqrsf, updatePqrsfStatus } from '@/lib/services/pqrsf_service'
import { subscribeEmailToNewsletter } from '@/lib/services/newsletter_service'
import { sendPqrsfConfirmationEmail } from '@/lib/email/pqrsf_email_service'
import {
  validatePqrsfInput,
  hasPqrsfErrors,
  type PqrsfFormInput,
  type PqrsfValidationErrors,
} from '@/lib/pqrsf/pqrsf_validation'
import { PQRSF_CASE_TYPE_LABELS, PQRSF_STATUS_VALUES } from '@/lib/pqrsf/pqrsf_constants'
import type { PqrsfCaseType, PqrsfStatus } from '@/types/database'
import { errorMessage } from './action_state'

// ============================================================
// Envío del formulario /contacto (FASE 5)
// ============================================================
export type PqrsfSubmitState = {
  // Error general (fallo de guardado, o "revisa los campos").
  error?: string
  // Errores por campo — la UI los pinta junto a cada input y NO borra el
  // formulario (FASE 14).
  fieldErrors?: PqrsfValidationErrors
  // Éxito: la PQRSF se guardó. `radicado` alimenta la pantalla de
  // confirmación.
  radicado?: string
  // La PQRSF se guardó, pero el correo de confirmación no pudo enviarse
  // (FASE 8: "el fallo del envío de correo no debe hacer desaparecer una
  // PQRSF correctamente guardada"). La UI muestra el radicado igual, con
  // este aviso.
  emailWarning?: string
}

async function getOptionalProfileId(): Promise<string | null> {
  const supabase = await createClient()
  const {
    data: { user },
  } = await supabase.auth.getUser()
  return user?.id ?? null
}

function formString(formData: FormData, key: string): string {
  const value = formData.get(key)
  return typeof value === 'string' ? value : ''
}

// Flujo (ver diagrama del requisito):
//   validación cliente -> Server Action -> validación servidor -> Supabase
//   (create_pqrsf, que genera el radicado) -> correo Resend -> respuesta.
// La persistencia se garantiza ANTES del correo: si Resend falla, la PQRSF
// ya está guardada y se responde con `emailWarning`, nunca con `error`.
export async function submitPqrsfAction(
  _prevState: PqrsfSubmitState,
  formData: FormData
): Promise<PqrsfSubmitState> {
  try {
    const input: PqrsfFormInput = {
      fullName: formString(formData, 'fullName'),
      documentType: formString(formData, 'documentType'),
      documentNumber: formString(formData, 'documentNumber'),
      email: formString(formData, 'email'),
      phone: formString(formData, 'phone'),
      caseType: formString(formData, 'caseType'),
      reason: formString(formData, 'reason'),
      subject: formString(formData, 'subject'),
      details: formString(formData, 'details'),
      acceptedTerms: formData.get('acceptedTerms') === 'true',
    }
    const newsletterOptIn = formData.get('newsletterOptIn') === 'true'

    // Segunda validación, autoritativa (nunca se confía solo en el
    // navegador — FASE 13).
    const fieldErrors = validatePqrsfInput(input)
    if (hasPqrsfErrors(fieldErrors)) {
      return { error: 'Revisa los campos marcados e inténtalo de nuevo.', fieldErrors }
    }

    const profileId = await getOptionalProfileId()

    // create_pqrsf resuelve profile_id (auth.uid()) y genera el radicado de
    // forma segura contra concurrencia (SEQUENCE en Postgres).
    const { radicado } = await createPqrsf({
      fullName: input.fullName.trim(),
      documentType: input.documentType,
      documentNumber: input.documentNumber.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone.trim(),
      caseType: input.caseType as PqrsfCaseType,
      reason: input.reason.trim(),
      subject: input.subject.trim(),
      details: input.details.trim(),
      orderId: input.orderId ?? null,
    })

    // --- A partir de acá la PQRSF YA está persistida. Nada de lo que sigue
    //     puede hacerla "desaparecer". ---

    // Correo de confirmación (Resend). Best-effort: si falla, se informa
    // como aviso, no como error.
    let emailWarning: string | undefined
    try {
      const emailResult = await sendPqrsfConfirmationEmail(input.email.trim().toLowerCase(), {
        radicado,
        caseTypeLabel: PQRSF_CASE_TYPE_LABELS[input.caseType as PqrsfCaseType],
        reason: input.reason.trim(),
        subject: input.subject.trim(),
      })
      if (!emailResult.ok) {
        console.error(`PQRSF ${radicado}: fallo al enviar el correo de confirmación:`, emailResult.error)
        emailWarning =
          'Tu solicitud quedó registrada, pero no pudimos enviarte el correo de confirmación. Guarda tu número de radicado.'
      }
    } catch (err) {
      console.error(`PQRSF ${radicado}: excepción enviando el correo de confirmación:`, err)
      emailWarning =
        'Tu solicitud quedó registrada, pero no pudimos enviarte el correo de confirmación. Guarda tu número de radicado.'
    }

    // Newsletter (opcional, independiente de la PQRSF — FASE 7). Reutiliza
    // la infraestructura existente. Un fallo acá NUNCA afecta el resultado
    // de la PQRSF: solo se registra.
    if (newsletterOptIn) {
      const subResult = await subscribeEmailToNewsletter(
        input.email.trim().toLowerCase(),
        input.fullName.trim(),
        profileId
      )
      if (!subResult.ok) {
        console.error(`PQRSF ${radicado}: no se pudo suscribir ${input.email} al newsletter:`, subResult.error)
      }
    }

    return { radicado, emailWarning }
  } catch (err) {
    // La PQRSF no llegó a guardarse — el formulario NO se borra (FASE 14).
    return {
      error: errorMessage(err, 'No pudimos registrar tu solicitud en este momento. Inténtalo de nuevo en unos minutos.'),
    }
  }
}

// ============================================================
// Panel Admin — cambio de estado (FASE 9)
// ============================================================
export type UpdatePqrsfStatusResult = { error?: string }

export async function updatePqrsfStatusAction(
  id: string,
  status: PqrsfStatus
): Promise<UpdatePqrsfStatusResult> {
  try {
    await requireAdmin()

    if (!PQRSF_STATUS_VALUES.includes(status)) {
      return { error: 'Estado de PQRSF inválido' }
    }

    await updatePqrsfStatus(id, status)

    revalidatePath('/admin/pqrsf')
    revalidatePath(`/admin/pqrsf/${id}`)
    // La ficha del cliente muestra sus PQRS activas — refréscala también.
    revalidatePath('/admin/clientes', 'layout')

    return {}
  } catch (err) {
    return { error: errorMessage(err, 'No se pudo actualizar el estado de la PQRSF') }
  }
}
