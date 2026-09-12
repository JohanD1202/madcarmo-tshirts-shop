'use server'

import { revalidatePath } from 'next/cache'
import { withIpRateLimit, RATE_LIMITED_MESSAGE } from '@/lib/security/rate_limit'
import { validateSurveyInput, type SurveyFieldErrors } from '@/lib/surveys/survey_constants'
import { createSatisfactionSurvey } from '@/lib/services/satisfaction_survey_service'

// ============================================================
// Encuesta de satisfacción "Cuéntanos tu experiencia" — envío público
// ============================================================
// - NO requiere sesión: la puede enviar un visitante sin cuenta.
// - NO envía NINGÚN correo (ni Resend, ni MailerLite, ni notificación de
//   admin): el único destino es Supabase -> Analytics.
// - Rate limit por IP (5/hora), reutilizando lib/security/rate_limit (la
//   misma infra Postgres que PQRSF / newsletter).
// - Toda la validación relevante es server-side (lib/surveys/survey_constants):
//   nunca se confía en el formulario del modal.
// - La inserción va por la RPC SECURITY DEFINER create_satisfaction_survey,
//   que NO devuelve datos: esta acción no puede usarse para leer ni editar.

export type SubmitSurveyState = {
  error?: string
  fieldErrors?: SurveyFieldErrors
  success?: string
}

const SUCCESS_MESSAGE = 'Tu respuesta nos ayuda a mejorar la experiencia en Madcarmo.'
const GENERIC_ERROR =
  'No pudimos registrar tu respuesta en este momento. Inténtalo de nuevo en unos minutos.'

export async function submitSatisfactionSurveyAction(
  _prevState: SubmitSurveyState,
  formData: FormData
): Promise<SubmitSurveyState> {
  try {
    const rawNps = formData.get('npsScore')
    const npsScore =
      typeof rawNps === 'string' && /^-?\d+$/.test(rawNps.trim())
        ? Number.parseInt(rawNps.trim(), 10)
        : null

    const purchaseMotivations = formData
      .getAll('purchaseMotivations')
      .filter((value): value is string => typeof value === 'string')

    const rawSearchResult = formData.get('searchResult')
    const searchResult = typeof rawSearchResult === 'string' ? rawSearchResult : null

    const rawMessage = formData.get('improvementMessage')
    const improvementMessage = typeof rawMessage === 'string' ? rawMessage : null

    // Segunda validación, autoritativa.
    const validated = validateSurveyInput({
      npsScore,
      purchaseMotivations,
      searchResult,
      improvementMessage,
    })
    if (!validated.ok) {
      return {
        error: 'Revisa las respuestas marcadas e inténtalo de nuevo.',
        fieldErrors: validated.fieldErrors,
      }
    }

    // Antispam: la encuesta es pública y anónima; sin límite es un vector de
    // envíos masivos que ensuciaría el NPS. 5/hora por IP.
    const rl = await withIpRateLimit('satisfaction-survey', 5, 3600)
    if (!rl.allowed) return { error: RATE_LIMITED_MESSAGE }

    await createSatisfactionSurvey(validated.value)

    // El panel Admin -> Analytics lee esta tabla en el servidor: invalida su
    // caché de ruta para que la próxima visita del admin refleje la respuesta.
    revalidatePath('/admin/analytics')

    return { success: SUCCESS_MESSAGE }
  } catch (err) {
    // NUNCA se filtra el mensaje interno de Postgres/Supabase al usuario.
    console.error(
      '[survey] fallo al registrar la encuesta:',
      err instanceof Error ? err.message : 'desconocido'
    )
    return { error: GENERIC_ERROR }
  }
}
