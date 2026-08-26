import { randomBytes, createHash } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import { getNewsletterSubscriptionStatus, cancelNewsletterSubscription } from '@/lib/services/newsletter_service'

// newsletter_confirmation_tokens (ver 20260819000000_newsletter_subscribers.sql
// y 20260820000000_newsletter_confirmation_tokens_purpose.sql) tiene RLS
// deny-all: solo el service_role puede leerla/escribirla —
// createAdminClient() exclusivamente, nunca el cliente de sesión normal.
//
// Deliberadamente SIN ninguna dependencia de lib/services/verification_code_core.ts
// (el motor de códigos de 6 dígitos de autenticación): el Newsletter
// desuscribe por enlace de un solo clic, no por código, así que tiene su
// propia generación/hash de secreto acá — un cambio en el sistema de OTP de
// auth nunca puede afectar este archivo, y viceversa.
//
// IMPORTANTE — el flujo de confirmación por enlace (purpose='confirm') fue
// ELIMINADO: la suscripción ahora queda 'confirmed' de inmediato al enviar
// el formulario (ver requestNewsletterSubscriptionAction/
// upsertConfirmedNewsletterSubscription en newsletter_service.ts), sin
// email de Resend ni clic de por medio. Este archivo YA NO emite ni
// consume tokens purpose='confirm' — la tabla conserva esas filas
// históricas (no se borran, no rompen nada: el CHECK de la columna
// `purpose` sigue permitiendo 'confirm' por compatibilidad hacia atrás) y
// sigue existiendo únicamente para el purpose='unsubscribe' de abajo, que
// no cambió.
export const UNSUBSCRIBE_TOKEN_EXPIRATION_MINUTES = 400 * 24 * 60

const TOKEN_COLUMNS = 'id, email, token_hash, expires_at, used_at, created_at'

type TokenRow = {
  id: string
  email: string
  token_hash: string
  expires_at: string
  used_at: string | null
  created_at: string
}

type TokenPurpose = 'unsubscribe'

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

// Genera un token de desuscripción para el email. NUNCA invalida tokens de
// 'unsubscribe' previos del mismo email: cada correo del Newsletter lleva
// su propio enlace "Desuscribirme" en el pie, y todos deben seguir siendo
// válidos de forma independiente — mandar un correo nuevo no puede romper
// el enlace de uno anterior que el destinatario aún no abrió. Sin
// cooldown: no es una acción que un visitante dispare repetidamente, se
// genera automáticamente cada vez que se arma un correo.
//
// Sin caller en la app hoy (el único correo que lo usaba, la confirmación
// por Resend, fue eliminado — ver cabecera del archivo): se deja exportado
// a propósito, listo para cuando exista un envío de campañas desde Admin ->
// Promociones (ver getConfirmedSubscriberEmails en newsletter_service.ts,
// preparado con el mismo objetivo). El flujo actual (alta inmediata +
// MailerLite) no lo necesita: MailerLite gestiona su propio enlace de baja
// en los correos que él mismo envía.
export async function issueNewsletterUnsubscribeToken(email: string): Promise<string> {
  return insertToken(email, 'unsubscribe', UNSUBSCRIBE_TOKEN_EXPIRATION_MINUTES)
}

// Helper reutilizable para armar el enlace "Desuscribirme" de un futuro
// correo de campaña (ver comentario arriba) sin que cada plantilla tenga
// que construirlo a mano.
export async function getNewsletterUnsubscribeUrl(email: string): Promise<string> {
  const token = await issueNewsletterUnsubscribeToken(email)
  return `${siteUrl()}/newsletter/desuscribir?token=${token}`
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
