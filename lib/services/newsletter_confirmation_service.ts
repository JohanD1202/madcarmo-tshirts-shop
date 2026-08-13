import { randomBytes, createHash } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import { confirmNewsletterSubscription, getNewsletterSubscriptionStatus } from '@/lib/services/newsletter_service'

// newsletter_confirmation_tokens (ver 20260819000000_newsletter_subscribers.sql)
// tiene RLS deny-all: solo el service_role puede leerla/escribirla —
// createAdminClient() exclusivamente, nunca el cliente de sesión normal.
//
// Deliberadamente SIN ninguna dependencia de lib/services/verification_code_core.ts
// (el motor de códigos de 6 dígitos de autenticación): el Newsletter
// confirma por enlace de un solo clic, no por código, así que tiene su
// propia generación/hash de secreto acá — un cambio en el sistema de OTP de
// auth nunca puede afectar este archivo, y viceversa.

export const CONFIRMATION_TOKEN_EXPIRATION_MINUTES = 60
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

export type ConfirmationResult = 'confirmed' | 'already_confirmed' | 'expired' | 'invalid'

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase()
}

// 256 bits de entropía, codificados URL-safe para ir directo en el enlace
// del correo (?token=...) sin necesitar escape adicional.
function generateToken(): string {
  return randomBytes(32).toString('base64url')
}

function hashToken(token: string): string {
  return createHash('sha256').update(token).digest('hex')
}

async function getLatestUnusedTokenForEmail(email: string): Promise<TokenRow | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('newsletter_confirmation_tokens')
    .select(TOKEN_COLUMNS)
    .eq('email', normalizeEmail(email))
    .is('used_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw new AppError('No se pudo consultar el enlace de confirmación', error.code)

  return data as TokenRow | null
}

// Genera, guarda y devuelve un nuevo token de confirmación para el email,
// invalidando (marcando used_at) cualquier token anterior sin usar del
// mismo email — como mucho un enlace vivo por email a la vez, igual patrón
// que el OTP de auth pero sin compartir su código. Respeta un cooldown de
// reenvío (misma protección anti-abuso, mismo valor en segundos, sin
// reutilizar el módulo de auth).
export async function issueNewsletterConfirmationToken(email: string): Promise<string> {
  const admin = createAdminClient()
  const normalizedEmail = normalizeEmail(email)

  const previous = await getLatestUnusedTokenForEmail(normalizedEmail)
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

  const token = generateToken()
  const expiresAt = new Date(Date.now() + CONFIRMATION_TOKEN_EXPIRATION_MINUTES * 60_000).toISOString()

  const { error: insertError } = await admin.from('newsletter_confirmation_tokens').insert({
    email: normalizedEmail,
    token_hash: hashToken(token),
    expires_at: expiresAt,
  })

  if (insertError) throw new AppError('No se pudo generar el enlace de confirmación', insertError.code)

  return token
}

// Procesa el clic sobre el enlace del correo. Idempotente por diseño (ver
// requisito "evitar duplicados"): un token usado nunca vuelve a confirmar
// nada por sí mismo, pero si el email detrás de ese token ya terminó
// confirmado (por este mismo clic o por uno anterior), se informa como
// 'already_confirmed' en vez de fallar — nunca crea una segunda fila ni un
// segundo estado.
export async function consumeNewsletterConfirmationToken(token: string): Promise<ConfirmationResult> {
  const admin = createAdminClient()
  const tokenHash = hashToken(token)

  const { data, error } = await admin
    .from('newsletter_confirmation_tokens')
    .select(TOKEN_COLUMNS)
    .eq('token_hash', tokenHash)
    .maybeSingle()

  if (error) throw new AppError('No se pudo consultar el enlace de confirmación', error.code)

  const current = data as TokenRow | null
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

  await confirmNewsletterSubscription(current.email)

  return 'confirmed'
}
