import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import type { NewsletterSubscriptionStatus } from '@/types/database'

// newsletter_subscribers (ver 20260819000000_newsletter_subscribers.sql)
// tiene RLS deny-all: solo el service_role puede leerla/escribirla — igual
// patrón que account_password_verification_codes/newsletter_confirmation_tokens.
// Toda esta capa usa exclusivamente createAdminClient(), nunca el cliente de
// sesión normal, para que la lista de suscriptores nunca sea consultable
// desde el navegador.

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

type SubscriberRow = { status: NewsletterSubscriptionStatus }

// Estado actual de un email (o null si nunca se registró). Usado tanto por
// requestNewsletterSubscriptionAction (para no reenviar un código a quien ya
// está confirmado) como por app/mi-cuenta/page.tsx (estado inicial del
// checkbox "Quiero recibir el boletín...").
export async function getNewsletterSubscriptionStatus(email: string): Promise<NewsletterSubscriptionStatus | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('newsletter_subscribers')
    .select('status')
    .eq('email', normalizeEmail(email))
    .maybeSingle()

  if (error) throw new AppError('No se pudo consultar el estado de la suscripción', error.code)

  return (data as SubscriberRow | null)?.status ?? null
}

// Registra que un email pidió (o volvió a pedir) el enlace de confirmación.
// UPSERT sobre email (ver UNIQUE en 20260819010000_newsletter_subscribers_email_unique_constraint.sql):
// un mismo correo nunca termina en dos filas, incluso si ya estuvo
// 'unsubscribed' antes (ver requisito "volver a suscribirse") — simplemente
// reutiliza la misma fila y la vuelve a poner en 'pending', nunca 'confirmed'
// directamente. profileId se guarda solo si viene informado (sesión activa
// al momento de pedir el enlace); nunca se sobreescribe a NULL un
// profile_id ya guardado. `name` sí se sobreescribe siempre con el valor
// tecleado en ESTA solicitud (a diferencia de profileId): si alguien pide
// el enlace de nuevo con un nombre distinto, la fila debe reflejar el
// último nombre que escribió, no uno de una solicitud anterior — ver
// 20260919000000_newsletter_subscribers_name.sql. requestNewsletterSubscriptionAction
// ya garantiza que `name` nunca llegue vacío para una solicitud nueva.
export async function upsertPendingNewsletterSubscription(email: string, name: string, profileId: string | null): Promise<void> {
  const admin = createAdminClient()
  const normalizedEmail = normalizeEmail(email)

  const { error } = await admin
    .from('newsletter_subscribers')
    .upsert(
      {
        email: normalizedEmail,
        name,
        profile_id: profileId,
        status: 'pending',
        subscribed_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      { onConflict: 'email' }
    )

  if (error) throw new AppError('No se pudo registrar la suscripción', error.code)
}

// Confirma la suscripción tras un clic válido sobre el enlace del correo
// (consumeNewsletterConfirmationToken ya se llamó antes de esto). UPDATE, no
// upsert: la fila ya existe siempre (la crea upsertPendingNewsletterSubscription
// al pedir el enlace), y la confirmación casi nunca ocurre en la misma
// sesión/dispositivo que la solicitó — un upsert con profile_id explícito
// correría el riesgo de pisarlo con NULL si quien confirma no tiene sesión
// iniciada. UPDATE deja profile_id intacto y es naturalmente idempotente:
// si el email nunca pidió suscribirse, no crea una fila nueva. Solo a
// partir de acá el email cuenta como suscriptor activo (ver
// getConfirmedSubscriberEmails).
//
// Devuelve el `name` ya guardado (RETURNING, en la misma llamada — sin una
// segunda consulta aparte) para que consumeNewsletterConfirmationToken
// pueda sincronizarlo con MailerLite (fields.name -> $name) sin volver a
// tocar la base de datos. NULL si la fila es de antes de que este campo
// existiera (ver 20260919000000_newsletter_subscribers_name.sql).
export async function confirmNewsletterSubscription(email: string): Promise<string | null> {
  const admin = createAdminClient()
  const normalizedEmail = normalizeEmail(email)

  const { data, error } = await admin
    .from('newsletter_subscribers')
    .update({ status: 'confirmed', confirmed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('email', normalizedEmail)
    .select('name')
    .single()

  if (error) throw new AppError('No se pudo confirmar la suscripción', error.code)

  return (data?.name as string | null) ?? null
}

// Da de baja un email (Mi Cuenta -> desmarcar "Quiero recibir el boletín...").
// No borra la fila (conserva subscribed_at/confirmed_at como historial) —
// simplemente deja de contar como suscriptor activo porque
// getConfirmedSubscriberEmails filtra status = 'confirmed'. No-op silencioso
// si el email nunca se registró (nada que dar de baja).
export async function cancelNewsletterSubscription(email: string): Promise<void> {
  const admin = createAdminClient()
  const normalizedEmail = normalizeEmail(email)

  const { error } = await admin
    .from('newsletter_subscribers')
    .update({ status: 'unsubscribed', unsubscribed_at: new Date().toISOString(), updated_at: new Date().toISOString() })
    .eq('email', normalizedEmail)

  if (error) throw new AppError('No se pudo cancelar la suscripción', error.code)
}

// Preparado para Admin -> Promociones ("Enviar correo a todos los
// suscriptores del Newsletter", ver requisito de la tarea) — todavía sin UI
// que lo consuma. Únicamente suscriptores confirmed: nunca pending (no
// verificaron su correo) ni unsubscribed (se dieron de baja).
export async function getConfirmedSubscriberEmails(): Promise<string[]> {
  const admin = createAdminClient()
  const { data, error } = await admin.from('newsletter_subscribers').select('email').eq('status', 'confirmed')

  if (error) throw new AppError('No se pudo consultar los suscriptores confirmados', error.code)

  return (data ?? []).map((row) => row.email as string)
}
