'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireAdmin } from '@/lib/auth/require_admin'
import {
  createPqrsf,
  updatePqrsfStatus,
  getPqrsfStatusLookup,
  getAdminPqrsfDetail,
  respondPqrsf,
} from '@/lib/services/pqrsf_service'
import { subscribeEmailToNewsletter } from '@/lib/services/newsletter_service'
import {
  sendPqrsfConfirmationEmail,
  sendPqrsfResponseEmail,
} from '@/lib/email/pqrsf_email_service'
import { sendPqrsfCreatedAdminNotifications } from '@/lib/notifications/pqrsf_notifications_service'
import {
  validatePqrsfInput,
  hasPqrsfErrors,
  type PqrsfFormInput,
  type PqrsfValidationErrors,
} from '@/lib/pqrsf/pqrsf_validation'
import { isValidRadicado } from '@/lib/pqrsf/pqrsf_radicado'
import { checkRateLimit, withIpRateLimit, RATE_LIMITED_MESSAGE } from '@/lib/security/rate_limit'
import { PQRSF_CASE_TYPE_LABELS, PQRSF_STATUS_VALUES } from '@/lib/pqrsf/pqrsf_constants'
import type { PqrsfCaseType, PqrsfStatus, PublicPqrsfLookup } from '@/types/database'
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

    // Rate limit por IP: la creación de PQRSF está abierta a `anon` (RPC
    // create_pqrsf) sin CAPTCHA — sin límite es un vector de spam (quema la
    // secuencia de radicados, inunda el correo de admin). 5/hora por IP.
    const rl = await withIpRateLimit('pqrsf-create', 5, 3600)
    if (!rl.allowed) return { error: RATE_LIMITED_MESSAGE }

    const profileId = await getOptionalProfileId()

    // create_pqrsf resuelve profile_id (auth.uid()) y genera el radicado de
    // forma segura contra concurrencia (SEQUENCE en Postgres).
    const { id: pqrsfId, radicado } = await createPqrsf({
      fullName: input.fullName.trim(),
      documentType: input.documentType,
      documentNumber: input.documentNumber.trim(),
      email: input.email.trim().toLowerCase(),
      phone: input.phone.trim(),
      caseType: input.caseType as PqrsfCaseType,
      reason: input.reason.trim(),
      subject: input.subject.trim(),
      details: input.details.trim(),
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

    // Notificación a TODOS los administradores (FASE 16). Best-effort e
    // independiente del correo al cliente: su servicio ya traga cualquier
    // fallo internamente. El try/catch extra es defensa en profundidad — un
    // problema acá NUNCA debe afectar el resultado de la PQRSF (ya persistida).
    try {
      await sendPqrsfCreatedAdminNotifications(pqrsfId)
    } catch (err) {
      console.error(`PQRSF ${radicado}: excepción notificando a administradores:`, err)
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

// ============================================================
// Panel Admin — responder la PQRSF (En revisión -> Respondida)
// ============================================================
// Única acción que pasa una PQRSF a "Respondida": guarda la respuesta (RPC
// respond_pqrsf, que exige texto no vacío y estado 'en_revision') y LUEGO
// envía el correo al cliente. Igual criterio que updateReturnStatusAction:
// la respuesta ya quedó persistida, un fallo de correo se reporta como
// aviso (emailWarning), nunca revierte el cambio.
export type RespondPqrsfResult = { error?: string; emailWarning?: string }

const PQRSF_RESPONSE_MIN_LENGTH = 10
const PQRSF_RESPONSE_MAX_LENGTH = 5000

export async function respondPqrsfAction(id: string, message: string): Promise<RespondPqrsfResult> {
  try {
    await requireAdmin()

    const text = (message ?? '').trim()
    if (text.length < PQRSF_RESPONSE_MIN_LENGTH) {
      return { error: 'La respuesta es obligatoria. Redáctala con el detalle suficiente para el cliente.' }
    }
    if (text.length > PQRSF_RESPONSE_MAX_LENGTH) {
      return { error: `La respuesta es demasiado larga (máximo ${PQRSF_RESPONSE_MAX_LENGTH} caracteres).` }
    }

    await respondPqrsf(id, text)

    // --- La respuesta YA está persistida y el estado es 'respondida'. ---
    revalidatePath('/admin/pqrsf')
    revalidatePath(`/admin/pqrsf/${id}`)
    revalidatePath('/admin/clientes', 'layout')

    let emailWarning: string | undefined
    try {
      const pqrsf = await getAdminPqrsfDetail(id)
      if (pqrsf?.email) {
        const result = await sendPqrsfResponseEmail(pqrsf.email, {
          radicado: pqrsf.radicado,
          caseTypeLabel: PQRSF_CASE_TYPE_LABELS[pqrsf.case_type],
          subject: pqrsf.subject,
          responseMessage: pqrsf.response_message ?? text,
        })
        if (!result.ok) {
          emailWarning =
            'La respuesta quedó registrada, pero no se pudo enviar el correo al cliente. Contáctalo manualmente si es necesario.'
        }
      }
    } catch {
      emailWarning =
        'La respuesta quedó registrada, pero no se pudo enviar el correo al cliente. Contáctalo manualmente si es necesario.'
    }

    return { emailWarning }
  } catch (err) {
    return { error: errorMessage(err, 'No se pudo enviar la respuesta de la PQRSF') }
  }
}

// ============================================================
// Consulta pública de estado (FASE 9 / FASE 18) — /contacto
// ============================================================
// Server Action (no ruta GET con query params): el número de identificación
// es un dato personal y no debe viajar en una URL (historial del navegador,
// logs, header Referer) — mismo criterio que trackOrderAction. Requiere
// SIEMPRE los dos datos; la validación real de la combinación la hace la RPC
// get_pqrsf_status en el servidor. Cualquier fallo se devuelve como mensaje
// genérico: un visitante nunca ve detalles internos de Postgres/Supabase, ni
// se distingue "no existe" de "es de otra persona".
export type LookupPqrsfResult = { error: string } | { pqrsf: PublicPqrsfLookup }

const LOOKUP_NOT_FOUND_MESSAGE =
  'No encontramos una PQRSF con los datos proporcionados. Verifica tu número de identificación y número de radicado.'

export async function lookupPqrsfAction(
  documentNumber: string,
  radicado: string
): Promise<LookupPqrsfResult> {
  const doc = documentNumber.trim()
  // Se normaliza a mayúsculas igual que hace la RPC (UPPER(TRIM(...))): el
  // usuario puede escribir "pqrsf-mdc-1" y debe funcionar igual.
  const rad = radicado.trim().toUpperCase()

  if (!doc) return { error: 'Ingresa tu número de identificación.' }
  if (!rad) return { error: 'Ingresa tu número de radicado.' }
  // Filtro barato de forma antes de tocar la base — acepta el prefijo nuevo
  // (PQRSF-MDC-) y el histórico (PQRS-MDC-).
  if (!isValidRadicado(rad)) return { error: LOOKUP_NOT_FOUND_MESSAGE }

  // Rate limit (Fase 1 · H3 + Fase 2 · M2): radicado secuencial
  // (PQRSF-MDC-NNNN) + documento de baja entropía -> enumerable por fuerza
  // bruta (la RPC devuelve el asunto/detalle del caso, que el dueño
  // legítimo necesita para revisar su solicitud y para el PDF). Dos cubos:
  //   * por IP       -> 10/10 min.
  //   * por radicado -> 5/hora: aunque el atacante rote IPs, no puede
  //     probar más de 5 documentos por hora contra un mismo radicado.
  const [ipRl, radRl] = await Promise.all([
    withIpRateLimit('pqrsf-lookup', 10, 600),
    checkRateLimit({ key: `pqrsf-lookup-rad:${rad}`, max: 5, windowSeconds: 3600 }),
  ])
  if (!ipRl.allowed || !radRl.allowed) return { error: RATE_LIMITED_MESSAGE }

  try {
    const pqrsf = await getPqrsfStatusLookup(doc, rad)
    return pqrsf ? { pqrsf } : { error: LOOKUP_NOT_FOUND_MESSAGE }
  } catch {
    return {
      error:
        'No pudimos consultar tu solicitud en este momento. Inténtalo de nuevo en unos minutos.',
    }
  }
}
