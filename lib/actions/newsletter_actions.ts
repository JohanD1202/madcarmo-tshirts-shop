'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/lib/supabase/server'
import { requireUser } from '@/lib/auth/require_user'
import { AppError } from '@/lib/errors/app_error'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { checkRateLimit, withIpRateLimit, RATE_LIMITED_MESSAGE } from '@/lib/security/rate_limit'
import { type ActionState, errorMessage } from './action_state'
import { consumeNewsletterUnsubscribeToken, type UnsubscribeResult } from '@/lib/services/newsletter_confirmation_service'
import {
  upsertConfirmedNewsletterSubscription,
  cancelNewsletterSubscription,
  getNewsletterSubscriptionStatus,
  subscribeEmailToNewsletter,
} from '@/lib/services/newsletter_service'
import { getNewsletterDiscountPercentage } from '@/lib/services/newsletter_settings_service'
import { syncNewsletterSubscriberToMailerLite } from '@/lib/newsletter/mailerlite_client'

const SUBSCRIBED_MESSAGE = '¡Te has suscrito al Newsletter de Madcarmo!'
const ALREADY_SUBSCRIBED_MESSAGE =
  'Ya estás suscrito en nuestro newsletter, revisa tu correo en tu bandeja de entrada para que redimas tu cupón de descuento.'
const MAILERLITE_ERROR_MESSAGE = 'No pudimos completar tu suscripción en este momento. Intenta nuevamente en unos minutos.'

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

// Único punto de entrada del modal "SUSCRÍBETE" (Footer, Mi Cuenta y
// cualquier otro caller de NewsletterSubscribeForm.tsx). Flujo definitivo
// (ver requisito "cambio del funcionamiento del Newsletter" — YA NO existe
// confirmación por enlace/Resend):
//   1) valida nombre/email/consentimientos server-side (nunca confía solo
//      en la validación visual del modal),
//   2) registra al usuario como suscrito INMEDIATAMENTE en
//      newsletter_subscribers (status='confirmed', sin paso 'pending' —
//      ver upsertConfirmedNewsletterSubscription),
//   3) sincroniza email+nombre con MailerLite, que agrega al suscriptor al
//      grupo "Newsletter Madcarmo" (MAILERLITE_GROUP_ID) y dispara su
//      automatización de bienvenida YA configurada (correo con
//      MADCARMO10) — Madcarmo nunca envía ese correo ni ese código.
//
// Siempre reintenta la sincronización con MailerLite, incluso si el email
// ya estaba 'confirmed' de una solicitud anterior (a diferencia del viejo
// flujo, que no tenía motivo para reenumerar aquí): la operación entera es
// idempotente (upsert por email + upsert nativo de MailerLite, ver
// mailerlite_client.ts) así que repetir la solicitud con el mismo email
// nunca duplica nada, solo actualiza el nombre y reintenta el envío a
// MailerLite si la vez anterior falló (ver caso D del requisito "manejo de
// errores").
// `alreadySubscribed` distingue el segundo de los tres casos que el
// frontend debe separar con claridad (ver requisito "Newsletter: correo ya
// suscrito"):
//   1. suscripción nueva exitosa      -> success (SUBSCRIBED_MESSAGE)
//   2. el correo YA estaba 'confirmed' -> alreadySubscribed: true + message
//      (ALREADY_SUBSCRIBED_MESSAGE) — NUNCA el mensaje genérico de éxito
//   3. error real de MailerLite/backend -> error
// El caso 2 se resuelve SIEMPRE server-side (getNewsletterSubscriptionStatus,
// createAdminClient) — jamás se confía en una comprobación del cliente —, no
// crea ni actualiza ninguna fila y no vuelve a llamar a MailerLite: la
// operación es idempotente y el correo de bienvenida no se reenvía.
export type NewsletterSubscriptionState = ActionState & {
  discountPercentage?: number
  alreadySubscribed?: boolean
  message?: string
}

// discountPercentage viaja en la respuesta de la Server Action (nunca lo
// manda el cliente) para que NewsletterSubscribeForm pueda mostrar "te
// enviamos un cupón del X%" con el mismo % que Admin -> Promociones tiene
// configurado — getNewsletterDiscountPercentage() es la ÚNICA fuente de
// verdad de ese número en todo Madcarmo (misma función que ya usa
// NewsletterDiscountModal y, dentro de Postgres, create_checkout_order) —
// ver lib/services/newsletter_settings_service.ts. El mismo valor, leído
// una sola vez, se manda también a MailerLite como fields.newsletter_discount
// (ver syncNewsletterSubscriberToMailerLite) para que el correo de
// bienvenida ya diseñado muestre el % correcto — nunca dos lecturas ni dos
// configuraciones distintas. Si esta lectura falla, la suscripción entera
// NO debe fallar por eso (es un dato accesorio, no el registro en sí):
// discountPercentage queda undefined, el mensaje de éxito simplemente no
// añade la línea del cupón, y a MailerLite no se le manda ese campo.
export async function requestNewsletterSubscriptionAction(
  _prevState: ActionState,
  formData: FormData
): Promise<NewsletterSubscriptionState> {
  try {
    const name = (formData.get('name') as string | null)?.trim() ?? ''
    const email = (formData.get('email') as string | null)?.trim() ?? ''
    const dataConsent = formData.get('dataConsent') === 'true'
    const termsConsent = formData.get('termsConsent') === 'true'

    // Nunca se confía únicamente en la validación visual del modal (ver
    // NewsletterSubscribeForm.tsx) — server-side es donde de verdad se
    // decide si la solicitud puede completarse. Ninguna solicitud NUEVA
    // puede registrarse sin nombre (ver 20260919000000_newsletter_subscribers_name.sql).
    if (!name) return { error: 'El nombre es requerido' }
    const emailError = validateEmail(email)
    if (emailError) return { error: emailError }
    if (!dataConsent) return { error: 'Debes autorizar el tratamiento de tus datos personales para continuar.' }
    if (!termsConsent) return { error: 'Debes certificar que conoces los términos y condiciones para continuar.' }

    // SEGURIDAD (Fase 2 · M6): la suscripción es pública (Footer / modal) y
    // dispara un correo de bienvenida — sin límite es un vector de spam /
    // mail-bombing de terceros. 5/h por IP + 3/h por email (double opt-in y
    // toda la lógica de primera compra / MailerLite quedan intactos).
    const emailKeyLower = email.toLowerCase()
    const [ipRl, emailRl] = await Promise.all([
      withIpRateLimit('newsletter-subscribe', 5, 3600),
      checkRateLimit({ key: `newsletter-subscribe-email:${emailKeyLower}`, max: 3, windowSeconds: 3600 }),
    ])
    if (!ipRl.allowed || !emailRl.allowed) return { error: RATE_LIMITED_MESSAGE }

    const profileId = await getOptionalProfileId()

    // Comprobación server-side (nunca solo cliente): si el correo ya está
    // 'confirmed' en newsletter_subscribers, NO se vuelve a tratar como una
    // suscripción nueva — sin UPSERT (nada de registros duplicados) y sin
    // reenviar el correo de bienvenida/cupón. Cualquier otro estado (null,
    // 'pending' legacy, 'unsubscribed') sigue el flujo normal de alta: el
    // UPSERT sobre `email` reutiliza la misma fila, así que tampoco crea
    // duplicados (ver upsertConfirmedNewsletterSubscription).
    const existingStatus = await getNewsletterSubscriptionStatus(email)
    if (existingStatus === 'confirmed') {
      return { alreadySubscribed: true, message: ALREADY_SUBSCRIBED_MESSAGE }
    }

    await upsertConfirmedNewsletterSubscription(email, name, profileId)

    const discountPercentage = await getNewsletterDiscountPercentage().catch((err) => {
      console.error('Error leyendo el % de descuento del Newsletter:', err)
      return undefined
    })

    // MailerLite rechaza explícitamente la suscripción, o falla de forma
    // transitoria (red/5xx) — en ambos casos se informa el error acá, NUNCA
    // un éxito falso (ver requisito "manejo de errores", casos B y D). El
    // registro local ya quedó guardado como 'confirmed' (idempotente:
    // reintentar esta misma solicitud no crea una segunda fila ni un
    // segundo suscriptor en MailerLite), así que reenviar el formulario
    // simplemente reintenta la sincronización.
    const mailerliteResult = await syncNewsletterSubscriberToMailerLite(email, name, discountPercentage)
    if (!mailerliteResult.ok) {
      console.error(`Error sincronizando ${email} con MailerLite:`, mailerliteResult.error)
      return { error: MAILERLITE_ERROR_MESSAGE }
    }

    revalidatePath('/mi-cuenta')
    return { success: SUBSCRIBED_MESSAGE, discountPercentage }
  } catch (err) {
    return { error: errorMessage(err, MAILERLITE_ERROR_MESSAGE) }
  }
}

// Checkbox "Quiero recibir el boletín informativo con promociones" del Paso 2
// del Checkout (ver BuyerInfoForm.tsx / app/carrito/page.tsx). NO es una
// segunda lógica de suscripción: delega en subscribeEmailToNewsletter — la
// MISMA infraestructura (comprobación de estado + upsert +
// sincronización/grupo de MailerLite) que usan el modal del Footer y el
// checkbox de /contacto. Es un efecto secundario opcional del checkout: se
// invoca sin await desde el cliente al pulsar "Continuar" en el paso 2 y
// NUNCA bloquea ni afecta la compra. Idempotente: si el correo ya estaba
// suscrito no se duplica ni se reenvía la bienvenida. El profile_id sale
// SIEMPRE de la sesión del servidor (getOptionalProfileId), nunca del
// cliente; con guest checkout queda null, igual que en el Footer.
export async function subscribeNewsletterFromCheckoutAction(
  rawEmail: string,
  rawName: string
): Promise<{ ok: boolean }> {
  try {
    const email = (rawEmail ?? '').trim().toLowerCase()
    const name = (rawName ?? '').trim()
    if (validateEmail(email) || !name) return { ok: false }

    const profileId = await getOptionalProfileId()
    const result = await subscribeEmailToNewsletter(email, name, profileId)
    if (!result.ok) {
      console.error(`Checkout: no se pudo suscribir ${email} al newsletter:`, result.error)
    }
    return { ok: result.ok }
  } catch (err) {
    console.error('Checkout: excepción suscribiendo al newsletter:', err)
    return { ok: false }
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
