import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import { getNewsletterDiscountPercentage } from '@/lib/services/newsletter_settings_service'
import { syncNewsletterSubscriberToMailerLite } from '@/lib/newsletter/mailerlite_client'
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

// Registra un email como suscriptor CONFIRMADO de inmediato (ya no existe un
// paso de confirmación por enlace — ver requisito "suscripción inmediata").
// UPSERT sobre email (ver UNIQUE en 20260819010000_newsletter_subscribers_email_unique_constraint.sql):
// un mismo correo nunca termina en dos filas, incluso si ya estuvo
// 'unsubscribed' antes (requisito "volver a suscribirse") o si ya estaba
// 'confirmed' (reintento tras un fallo de MailerLite, o simplemente
// volver a enviar el formulario) — siempre reutiliza la misma fila.
// profileId se guarda solo si viene informado (sesión activa al momento de
// suscribirse); nunca se sobreescribe a NULL un profile_id ya guardado.
// `name` sí se sobreescribe siempre con el valor tecleado en ESTA solicitud
// (a diferencia de profileId) — ver 20260919000000_newsletter_subscribers_name.sql.
// requestNewsletterSubscriptionAction ya garantiza que `name` nunca llegue
// vacío. Reutiliza el mismo valor status='confirmed' que ya usaban
// create_checkout_order (descuento de primera compra, ver
// 20260821000000_newsletter_first_purchase_discount.sql) y
// getConfirmedSubscriberEmails — no requiere ninguna migración de esquema.
export async function upsertConfirmedNewsletterSubscription(email: string, name: string, profileId: string | null): Promise<void> {
  const admin = createAdminClient()
  const normalizedEmail = normalizeEmail(email)
  const now = new Date().toISOString()

  const { error } = await admin
    .from('newsletter_subscribers')
    .upsert(
      {
        email: normalizedEmail,
        name,
        profile_id: profileId,
        status: 'confirmed',
        subscribed_at: now,
        confirmed_at: now,
        updated_at: now,
      },
      { onConflict: 'email' }
    )

  if (error) throw new AppError('No se pudo registrar la suscripción', error.code)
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

export type SubscribeEmailResult =
  | { ok: true; alreadySubscribed: boolean }
  | { ok: false; error: string }

// Suscribe un email al Newsletter reutilizando EXACTAMENTE la misma
// infraestructura que el modal "SUSCRÍBETE"
// (requestNewsletterSubscriptionAction): comprobación de estado +
// upsertConfirmedNewsletterSubscription + sincronización con MailerLite. No
// hay tabla, cola ni lógica de suscripción paralela.
//
// Pensado para casos donde la suscripción es un EFECTO SECUNDARIO opcional
// de otra acción (ej. el checkbox "Acepto recibir información..." del
// formulario /contacto): el llamador decide qué hacer si falla, y el fallo
// NUNCA debe tumbar la acción principal. Idempotente: repetir con el mismo
// email no duplica nada. Si el email ya estaba 'confirmed', no reenvía el
// correo de bienvenida (alreadySubscribed: true).
export async function subscribeEmailToNewsletter(
  email: string,
  name: string,
  profileId: string | null
): Promise<SubscribeEmailResult> {
  try {
    const existingStatus = await getNewsletterSubscriptionStatus(email)
    if (existingStatus === 'confirmed') {
      return { ok: true, alreadySubscribed: true }
    }

    await upsertConfirmedNewsletterSubscription(email, name, profileId)

    const discountPercentage = await getNewsletterDiscountPercentage().catch(() => undefined)
    const syncResult = await syncNewsletterSubscriberToMailerLite(email, name, discountPercentage)
    if (!syncResult.ok) {
      return { ok: false, error: syncResult.error }
    }

    return { ok: true, alreadySubscribed: false }
  } catch (err) {
    return { ok: false, error: err instanceof AppError ? err.message : 'No se pudo completar la suscripción' }
  }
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

// Regla de elegibilidad de los correos de abandono (Pago Abandonado /
// Carrito Abandonado): de los emails dados, devuelve (normalizados) los que
// son suscriptores ACTIVOS del Newsletter — status = 'confirmed', por email,
// sin importar profile_id (invitados incluidos). Misma condición que las
// RPC list_abandoned_*_for_mailerlite (20261019000000); acá es la defensa
// previa a MailerLite. Un error se propaga: el llamador NO debe enviar nada
// si no pudo comprobarlo (falla cerrado).
export async function getConfirmedNewsletterEmailsAmong(emails: string[]): Promise<Set<string>> {
  const normalized = Array.from(new Set(emails.map(normalizeEmail).filter(Boolean)))
  if (normalized.length === 0) return new Set()

  const admin = createAdminClient()
  const { data, error } = await admin
    .from('newsletter_subscribers')
    .select('email')
    .eq('status', 'confirmed')
    .in('email', normalized)

  if (error) throw new AppError('No se pudo consultar los suscriptores confirmados', error.code)

  return new Set((data ?? []).map((row) => normalizeEmail(row.email as string)))
}
