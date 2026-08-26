import { randomBytes, createHash } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import { confirmNewsletterSubscription, cancelNewsletterSubscription, getNewsletterSubscriptionStatus } from '@/lib/services/newsletter_service'
import { syncNewsletterSubscriberToMailerLite } from '@/lib/newsletter/mailerlite_client'

// newsletter_confirmation_tokens (ver 20260819000000_newsletter_subscribers.sql
// y 20260820000000_newsletter_confirmation_tokens_purpose.sql) tiene RLS
// deny-all: solo el service_role puede leerla/escribirla —
// createAdminClient() exclusivamente, nunca el cliente de sesión normal.
//
// Deliberadamente SIN ninguna dependencia de lib/services/verification_code_core.ts
// (el motor de códigos de 6 dígitos de autenticación): el Newsletter
// confirma/desuscribe por enlace de un solo clic, no por código, así que
// tiene su propia generación/hash de secreto acá — un cambio en el sistema
// de OTP de auth nunca puede afectar este archivo, y viceversa.
//
// Una sola tabla, un solo mecanismo de generación/hash/consumo, dos
// `purpose` ('confirm' | 'unsubscribe') — evita duplicar la infraestructura
// de tokens para algo que ya existe y es igual de seguro para ambos casos.

export const CONFIRMATION_TOKEN_EXPIRATION_MINUTES = 60
// Los enlaces de "Desuscribirme" van al pie de CADA correo del Newsletter
// (incluyendo futuras promociones) y deben seguir funcionando aunque el
// destinatario los abra mucho después — a diferencia del token de
// confirmación, este nunca se invalida al emitir uno nuevo (ver
// issueNewsletterUnsubscribeToken). ~400 días: efectivamente permanente
// para el uso real, sin dejar la columna expires_at sin valor.
export const UNSUBSCRIBE_TOKEN_EXPIRATION_MINUTES = 400 * 24 * 60
const RESEND_COOLDOWN_SECONDS = 60

const TOKEN_COLUMNS = 'id, email, token_hash, expires_at, used_at, created_at'

type TokenRow = {
  id: string
  email: string
  token_hash: string
  expires_at: string
  used_at: string | null
  created_at: string
}

type TokenPurpose = 'confirm' | 'unsubscribe'

export type ConfirmationResult = 'confirmed' | 'already_confirmed' | 'expired' | 'invalid'
export type UnsubscribeResult = 'unsubscribed' | 'already_unsubscribed' | 'expired' | 'invalid'

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

function siteUrl(): string {
  return process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'
}

// 256 bits de entropía, codificados URL-safe para ir directo en el enlace
// del correo (?token=...) sin necesitar escape adicional.
function generateToken(): string {
  return randomBytes(32).toString('base64url')
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

async function getLatestUnusedTokenForEmail(email: string, purpose: TokenPurpose): Promise<TokenRow | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('newsletter_confirmation_tokens')
    .select(TOKEN_COLUMNS)
    .eq('email', normalizeEmail(email))
    .eq('purpose', purpose)
    .is('used_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw new AppError('No se pudo consultar el enlace', error.code)

  return data as TokenRow | null
}

// Busca un token por su hash, siempre acotado al purpose esperado: un token
// de 'confirm' nunca es un token 'unsubscribe' válido y viceversa, aunque
// alguien manipulara la URL para probarlo en la página equivocada.
async function getTokenByHash(token: string, purpose: TokenPurpose): Promise<TokenRow | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('newsletter_confirmation_tokens')
    .select(TOKEN_COLUMNS)
    .eq('token_hash', hashToken(token))
    .eq('purpose', purpose)
    .maybeSingle()

  if (error) throw new AppError('No se pudo consultar el enlace', error.code)

  return data as TokenRow | null
}

async function insertToken(email: string, purpose: TokenPurpose, expirationMinutes: number): Promise<string> {
  const admin = createAdminClient()
  const token = generateToken()
  const expiresAt = new Date(Date.now() + expirationMinutes * 60_000).toISOString()

  const { error } = await admin.from('newsletter_confirmation_tokens').insert({
    email: normalizeEmail(email),
    purpose,
    token_hash: hashToken(token),
    expires_at: expiresAt,
  })

  if (error) throw new AppError('No se pudo generar el enlace', error.code)

  return token
}

// Genera, guarda y devuelve un nuevo token de confirmación para el email,
// invalidando (marcando used_at) cualquier token de 'confirm' anterior sin
// usar del mismo email — como mucho un enlace de confirmación vivo por
// email a la vez. Respeta un cooldown de reenvío (misma protección
// anti-abuso, mismo valor en segundos, sin reutilizar el módulo de auth).
export async function issueNewsletterConfirmationToken(email: string): Promise<string> {
  const admin = createAdminClient()
  const normalizedEmail = normalizeEmail(email)

  const previous = await getLatestUnusedTokenForEmail(normalizedEmail, 'confirm')
  if (previous) {
    const secondsSinceLastSend = (Date.now() - new Date(previous.created_at).getTime()) / 1000
    if (secondsSinceLastSend < RESEND_COOLDOWN_SECONDS) {
      throw new AppError('Espera unos segundos antes de solicitar un nuevo correo de confirmación.', 'COOLDOWN_ACTIVE')
    }

    const { error: invalidateError } = await admin
      .from('newsletter_confirmation_tokens')
      .update({ used_at: new Date().toISOString() })
      .eq('id', previous.id)

    if (invalidateError) throw new AppError('No se pudo generar el enlace de confirmación', invalidateError.code)
  }

  return insertToken(normalizedEmail, 'confirm', CONFIRMATION_TOKEN_EXPIRATION_MINUTES)
}

// Genera un token de desuscripción para el email. A diferencia del de
// confirmación, NUNCA invalida tokens de 'unsubscribe' previos del mismo
// email: cada correo enviado (confirmación, y en el futuro promociones)
// lleva su propio enlace "Desuscribirme" en el pie, y todos deben seguir
// siendo válidos de forma independiente — mandar un correo nuevo no puede
// romper el enlace de uno anterior que el destinatario aún no abrió. Sin
// cooldown: no es una acción que un visitante dispare repetidamente, se
// genera automáticamente cada vez que se arma un correo del Newsletter.
export async function issueNewsletterUnsubscribeToken(email: string): Promise<string> {
  return insertToken(email, 'unsubscribe', UNSUBSCRIBE_TOKEN_EXPIRATION_MINUTES)
}

// Helper reutilizable para armar el enlace "Desuscribirme" de cualquier
// correo del Newsletter (confirmación hoy; promociones desde Admin en el
// futuro, ver requisito) sin que cada plantilla tenga que construirlo a
// mano.
export async function getNewsletterUnsubscribeUrl(email: string): Promise<string> {
  const token = await issueNewsletterUnsubscribeToken(email)
  return `${siteUrl()}/newsletter/desuscribir?token=${token}`
}

// Procesa el clic sobre el botón del correo. Idempotente por diseño (ver
// requisito "evitar duplicados"): un token usado nunca vuelve a confirmar
// nada por sí mismo, pero si el email detrás de ese token ya terminó
// confirmado (por este mismo clic o por uno anterior), se informa como
// 'already_confirmed' en vez de fallar — nunca crea una segunda fila ni un
// segundo estado.
export async function consumeNewsletterConfirmationToken(token: string): Promise<ConfirmationResult> {
  const admin = createAdminClient()
  const current = await getTokenByHash(token, 'confirm')
  if (!current) return 'invalid'

  if (current.used_at) {
    const status = await getNewsletterSubscriptionStatus(current.email)
    return status === 'confirmed' ? 'already_confirmed' : 'invalid'
  }

  if (new Date(current.expires_at).getTime() < Date.now()) return 'expired'

  const { error: consumeError } = await admin
    .from('newsletter_confirmation_tokens')
    .update({ used_at: new Date().toISOString() })
    .eq('id', current.id)

  if (consumeError) throw new AppError('No se pudo confirmar la suscripción', consumeError.code)

  // Orden estricto (ver requisito): 1) token ya validado arriba, 2) acá se
  // marca confirmado, 3) el mismo UPDATE devuelve el nombre asociado (sin
  // una segunda consulta), 4-5) se sincroniza con MailerLite (email + name
  // + grupo) en una sola llamada, 6) MailerLite dispara su automatización
  // ya configurada para ese grupo.
  const subscriberName = await confirmNewsletterSubscription(current.email)

  // Recién AQUÍ (clic válido sobre el enlace, no al pedirlo) se sincroniza
  // con MailerLite: solo entra a la automatización de bienvenida (correo
  // con MADCARMO10, personalizado con $name) un email ya verificado como
  // propio, nunca uno recién tecleado en el formulario. Best-effort — un
  // fallo de MailerLite (red, credencial, etc.) nunca debe impedir que la
  // confirmación en Madcarmo se complete: el registro en
  // newsletter_subscribers ya es la fuente de verdad de "está suscrito";
  // MailerLite es responsable únicamente del envío del correo de
  // bienvenida (nunca se reintenta ese envío desde acá ni se manda un
  // correo de reemplazo con Resend).
  const mailerliteResult = await syncNewsletterSubscriberToMailerLite(current.email, subscriberName)
  if (!mailerliteResult.ok) {
    console.error(`Error sincronizando ${current.email} con MailerLite tras confirmar el Newsletter:`, mailerliteResult.error)
  }

  return 'confirmed'
}

// Procesa el clic sobre "Desuscribirme". Igual patrón idempotente que la
// confirmación: un token de 'unsubscribe' ya usado no vuelve a cancelar
// nada por sí mismo. Si al reconsultar el email sigue 'unsubscribed', se
// informa como 'already_unsubscribed'; si en cambio ya no lo está (el
// usuario se volvió a suscribir después de usar este mismo enlace, ver
// requisito "volver a suscribirse"), se trata como 'invalid' en vez de
// desuscribirlo de nuevo — un enlace viejo nunca debe pisar una decisión
// más reciente del usuario.
export async function consumeNewsletterUnsubscribeToken(token: string): Promise<UnsubscribeResult> {
  const admin = createAdminClient()
  const current = await getTokenByHash(token, 'unsubscribe')
  if (!current) return 'invalid'

  if (current.used_at) {
    const status = await getNewsletterSubscriptionStatus(current.email)
    return status === 'unsubscribed' ? 'already_unsubscribed' : 'invalid'
  }

  if (new Date(current.expires_at).getTime() < Date.now()) return 'expired'

  const { error: consumeError } = await admin
    .from('newsletter_confirmation_tokens')
    .update({ used_at: new Date().toISOString() })
    .eq('id', current.id)

  if (consumeError) throw new AppError('No se pudo cancelar la suscripción', consumeError.code)

  await cancelNewsletterSubscription(current.email)

  return 'unsubscribed'
}
