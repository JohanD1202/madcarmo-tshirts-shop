'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require_user'
import { AppError } from '@/lib/errors/app_error'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { type ActionState, errorMessage } from './action_state'
import {
  issueNewsletterConfirmationToken,
  consumeNewsletterConfirmationToken,
  consumeNewsletterUnsubscribeToken,
  type ConfirmationResult,
  type UnsubscribeResult,
} from '@/lib/services/newsletter_confirmation_service'
import { getNewsletterSubscriptionStatus, upsertPendingNewsletterSubscription, cancelNewsletterSubscription } from '@/lib/services/newsletter_service'
import { sendNewsletterConfirmationEmail } from '@/lib/email/newsletter_email_service'
import { hasPaidOrderForEmail } from '@/lib/services/orders_service'
import { getNewsletterDiscountPercentage } from '@/lib/services/newsletter_settings_service'

const GENERIC_SENT_MESSAGE = 'Te hemos enviado un correo de confirmación. Revisa tu bandeja de entrada y haz clic en el botón para confirmar tu suscripción.'

// Igual patrón que requireUser(), pero sin lanzar si no hay sesión: el
// Newsletter (Footer y, opcionalmente, Mi Cuenta con sesión) funciona tanto
// para visitantes sin cuenta Madcarmo como para usuarios autenticados. Cuando
// sí hay sesión, su id se guarda como profile_id (vínculo best-effort, ver
// newsletter_service.ts) para que Mi Cuenta pueda reconocer más adelante que
// esta suscripción pertenece a esa cuenta, aunque el email usado en el
// formulario no tiene por qué ser editable por el visitante todavía.
async function getOptionalProfileId(): Promise<string | null> {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  return user?.id ?? null
}

function buildConfirmationUrl(token: string): string {
  const siteUrl = process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
  return `${siteUrl}/newsletter/confirmar?token=${token}`
}

// Dispara tanto el envío inicial ("SUSCRIBIRME") como "Reenviar correo de
// confirmación": ambas son la misma operación (invalidar el token anterior
// sin usar de ese email, generar uno nuevo, reiniciar expiración y cooldown
// — ver issueNewsletterConfirmationToken). Nunca confía en los checkboxes
// del cliente sin más: los revalida acá, server-side, antes de enviar
// ningún correo.
//
// Respuesta deliberadamente genérica en todos los casos (incluso si el
// email ya estaba confirmado): revelar esa diferencia permitiría a
// cualquier visitante enumerar qué correos ya están suscritos probando uno
// por uno. Si el email ya está confirmado, simplemente no se genera token
// ni se envía correo — la operación es idempotente y nunca crea duplicados.
export async function requestNewsletterSubscriptionAction(
  _prevState: ActionState,
  formData: FormData
): Promise<ActionState> {
  try {
    const email = (formData.get('email') as string | null)?.trim() ?? ''
    const dataConsent = formData.get('dataConsent') === 'true'
    const termsConsent = formData.get('termsConsent') === 'true'

    const emailError = validateEmail(email)
    if (emailError) return { error: emailError }
    if (!dataConsent) return { error: 'Debes autorizar el tratamiento de tus datos personales para continuar.' }
    if (!termsConsent) return { error: 'Debes certificar que conoces los términos y condiciones para continuar.' }

    const existingStatus = await getNewsletterSubscriptionStatus(email)
    if (existingStatus === 'confirmed') {
      return { success: GENERIC_SENT_MESSAGE }
    }

    const profileId = await getOptionalProfileId()
    await upsertPendingNewsletterSubscription(email, profileId)

    const token = await issueNewsletterConfirmationToken(email)

    const result = await sendNewsletterConfirmationEmail(email, buildConfirmationUrl(token))
    if (!result.ok) {
      console.error(`Error enviando correo de confirmación de Newsletter a ${email}:`, result.error)
      return { error: 'No pudimos enviar el correo de confirmación. Intenta nuevamente en unos minutos.' }
    }

    return { success: GENERIC_SENT_MESSAGE }
  } catch (err) {
    if (err instanceof AppError && err.code === 'COOLDOWN_ACTIVE') {
      return { error: err.message }
    }
    return { error: errorMessage(err, 'No pudimos enviar el correo de confirmación. Intenta nuevamente en unos minutos.') }
  }
}

export type ConfirmNewsletterTokenState = ActionState & { status: ConfirmationResult }

// Procesa el clic sobre el botón del correo (ver app/newsletter/confirmar).
// Nunca lanza por token expirado/inválido/ya usado — esos son resultados
// esperados que la página debe poder mostrar de forma amigable, no errores.
export async function confirmNewsletterSubscriptionTokenAction(token: string): Promise<ConfirmNewsletterTokenState> {
  try {
    const status = await consumeNewsletterConfirmationToken(token)

    // Sin efecto si nadie está viendo /mi-cuenta ahora mismo (ej. alguien
    // confirmando desde el enlace del Footer sin sesión) — revalidatePath es
    // un no-op seguro para rutas que no están en caché.
    if (status === 'confirmed') revalidatePath('/mi-cuenta')

    return { status }
  } catch {
    return { status: 'invalid', error: 'No pudimos confirmar tu suscripción. Intenta nuevamente.' }
  }
}

export type UnsubscribeNewsletterTokenState = ActionState & { status: UnsubscribeResult }

// Procesa el clic sobre "Desuscribirme" al pie de un correo del Newsletter
// (ver app/newsletter/desuscribir). Funciona sin sesión — el email sale
// exclusivamente del token, nunca de un parámetro que el visitante pueda
// manipular. Nunca lanza por token expirado/inválido/ya usado — esos son
// resultados esperados que la página debe poder mostrar de forma amigable.
export async function unsubscribeNewsletterByTokenAction(token: string): Promise<UnsubscribeNewsletterTokenState> {
  try {
    const status = await consumeNewsletterUnsubscribeToken(token)

    // Sin efecto si nadie está viendo /mi-cuenta ahora mismo — revalidatePath
    // es un no-op seguro para rutas que no están en caché.
    if (status === 'unsubscribed') revalidatePath('/mi-cuenta')

    return { status }
  } catch {
    return { status: 'invalid', error: 'No pudimos procesar tu solicitud de desuscripción.' }
  }
}

export type NewsletterCheckoutBenefit = { eligible: boolean; percentage: number }

// Vista previa del beneficio de primera compra del Newsletter para el
// checkout (ver requisito 26: "si el usuario NO es elegible, no mostrar un
// descuento ficticio"). Consulta real a Supabase (nunca un valor confiado
// del cliente) para decidir qué mostrar ANTES de pagar, pero no es la
// verificación definitiva: create_checkout_order (SECURITY DEFINER, ver
// 20260821000000_newsletter_first_purchase_discount.sql) vuelve a calcular
// todo desde cero al crear el pedido, sin importar lo que esta acción haya
// devuelto. Sin requireUser(): el checkout de invitado debe poder mostrar
// esta vista previa también, con el correo que el comprador está tipeando.
export async function getNewsletterCheckoutBenefitAction(email: string): Promise<NewsletterCheckoutBenefit> {
  const trimmedEmail = email.trim()
  if (validateEmail(trimmedEmail)) return { eligible: false, percentage: 0 }

  const [status, alreadyPurchased, percentage] = await Promise.all([
    getNewsletterSubscriptionStatus(trimmedEmail),
    hasPaidOrderForEmail(trimmedEmail),
    getNewsletterDiscountPercentage(),
  ])

  return { eligible: status === 'confirmed' && !alreadyPurchased, percentage }
}

// Mi Cuenta -> desmarcar "Quiero recibir el boletín...". Requiere sesión
// (requireUser()): el email a dar de baja sale siempre de la sesión del
// servidor, nunca de un input del formulario — así nadie puede desuscribir
// el correo de otra persona.
export async function unsubscribeNewsletterAction(): Promise<ActionState> {
  try {
    const user = await requireUser()
    if (!user.email) throw new AppError('Tu cuenta no tiene un correo asociado', 'MISSING_EMAIL')

    await cancelNewsletterSubscription(user.email)

    revalidatePath('/mi-cuenta')
    return { success: 'Cancelaste tu suscripción al Newsletter.' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al cancelar tu suscripción') }
  }
}
