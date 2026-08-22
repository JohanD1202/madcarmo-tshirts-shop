import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import {
  CODE_EXPIRATION_MINUTES,
  RESEND_COOLDOWN_SECONDS,
  MAX_ATTEMPTS,
  hashCode,
  generateSixDigitCode,
} from '@/lib/services/verification_code_core'

// CODE_EXPIRATION_MINUTES se re-exporta desde acá (en vez de que los
// consumidores importen de verification_code_core.ts directamente) porque
// account_email_service.ts ya lo importa de este módulo — reexportarlo
// evita tocar ese import existente. RESEND_COOLDOWN_SECONDS/MAX_ATTEMPTS
// son de uso interno de este archivo únicamente, no necesitan re-exportarse.
export { CODE_EXPIRATION_MINUTES }

// account_password_verification_codes (ver
// 20260807000000_account_password_verification_codes.sql) tiene RLS
// deny-all: ningún cliente autenticado/anónimo puede leerla o escribirla,
// solo el service_role. Por eso este servicio usa exclusivamente
// createAdminClient() — nunca el cliente de sesión normal — igual patrón
// que order_notifications_service.ts con get_admin_emails.
//
// purpose distingue los cuatro flujos que comparten esta tabla:
// 'set_password' (Mi Cuenta -> Autenticación, requiere sesión),
// 'account_recovery' (Olvidé mi Contraseña, sin sesión previa — ver
// lib/services/account_recovery_service.ts), 'signup' (verificar el correo
// al Registrarse — ver lib/services/account_signup_service.ts) y
// 'change_email' (Mi Cuenta -> Autenticación -> Cambiar Correo). Un código
// de un purpose nunca es válido para otro, y generar/invalidar un código de
// un purpose nunca toca el código vivo de otro purpose para el mismo
// profile_id (ver 20260822010000_account_verification_purposes_signup_and_email_change.sql).
export type VerificationCodePurpose = 'set_password' | 'account_recovery' | 'signup' | 'change_email'

const CODE_COLUMNS = 'id, code_hash, attempts, expires_at, used_at, created_at, new_email'

type CodeRow = {
  id: string
  code_hash: string
  attempts: number
  expires_at: string
  used_at: string | null
  created_at: string
  new_email: string | null
}

async function getLatestUnusedCode(profileId: string, purpose: VerificationCodePurpose): Promise<CodeRow | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('account_password_verification_codes')
    .select(CODE_COLUMNS)
    .eq('profile_id', profileId)
    .eq('purpose', purpose)
    .is('used_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw new AppError('No se pudo consultar el código de verificación', error.code)

  return data as CodeRow | null
}

// Genera, guarda y devuelve un nuevo código de 6 dígitos para el perfil,
// invalidando cualquier código anterior sin usar del MISMO purpose (como
// mucho un código vivo por perfil+purpose a la vez) y respetando el
// cooldown de reenvío. El código en claro solo vive en el valor de retorno
// — para enviarlo por correo inmediatamente — nunca se persiste sin
// hashear. `newEmail` solo aplica a purpose='change_email' (ver comentario
// de la columna en la migración): se guarda junto al código para que
// verifyAndConsumePasswordCode sepa qué correo aplicar tras validarlo, sin
// depender de lo que mande el formulario en ese segundo paso.
export async function issuePasswordVerificationCode(
  profileId: string,
  purpose: VerificationCodePurpose,
  newEmail?: string
): Promise<string> {
  const admin = createAdminClient()

  const previous = await getLatestUnusedCode(profileId, purpose)
  if (previous) {
    const secondsSinceLastSend = (Date.now() - new Date(previous.created_at).getTime()) / 1000
    if (secondsSinceLastSend < RESEND_COOLDOWN_SECONDS) {
      // Tiempo real restante (nunca un texto fijo) — la UI lo extrae con
      // parseCooldownSeconds (ver lib/auth/verification_code_messages.ts)
      // para mostrar una cuenta regresiva real en vez de un mensaje
      // estático, así que el formato de este mensaje debe coincidir
      // exactamente con ese parser si se cambia acá.
      const remainingSeconds = Math.ceil(RESEND_COOLDOWN_SECONDS - secondsSinceLastSend)
      throw new AppError(
        `Espera ${remainingSeconds} segundo${remainingSeconds === 1 ? '' : 's'} antes de solicitar un nuevo código.`,
        'COOLDOWN_ACTIVE'
      )
    }

    const { error: invalidateError } = await admin
      .from('account_password_verification_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('id', previous.id)

    if (invalidateError) throw new AppError('No se pudo generar el código de verificación', invalidateError.code)
  }

  const code = generateSixDigitCode()
  const expiresAt = new Date(Date.now() + CODE_EXPIRATION_MINUTES * 60_000).toISOString()

  const { error: insertError } = await admin.from('account_password_verification_codes').insert({
    profile_id: profileId,
    purpose,
    code_hash: hashCode(code),
    expires_at: expiresAt,
    new_email: newEmail ?? null,
  })

  if (insertError) throw new AppError('No se pudo generar el código de verificación', insertError.code)

  return code
}

// Verifica el código ingresado contra el último código sin usar del
// perfil+purpose y, si coincide, lo marca como consumido (un solo uso).
// Nunca confía en el profileId del cliente sin más: quien llama debe
// resolverlo server-side (requireUser() para set_password/change_email,
// findAuthUserForRecovery() para account_recovery,
// createOrResumeSignupAccount() para signup), nunca desde el formulario.
// Devuelve `newEmail` (solo no-null para purpose='change_email') para que
// quien llama aplique exactamente el correo que se verificó, nunca uno que
// mande el formulario del segundo paso.
export async function verifyAndConsumePasswordCode(
  profileId: string,
  code: string,
  purpose: VerificationCodePurpose
): Promise<{ newEmail: string | null }> {
  const admin = createAdminClient()
  const current = await getLatestUnusedCode(profileId, purpose)

  if (!current || new Date(current.expires_at).getTime() < Date.now()) {
    throw new AppError('El código ha expirado. Solicita uno nuevo.', 'CODE_EXPIRED')
  }

  if (current.attempts >= MAX_ATTEMPTS) {
    await admin
      .from('account_password_verification_codes')
      .update({ used_at: new Date().toISOString() })
      .eq('id', current.id)
    throw new AppError('El código ha expirado. Solicita uno nuevo.', 'CODE_EXPIRED')
  }

  if (hashCode(code) !== current.code_hash) {
    await admin
      .from('account_password_verification_codes')
      .update({ attempts: current.attempts + 1 })
      .eq('id', current.id)
    throw new AppError('El código no es correcto.', 'CODE_INVALID')
  }

  const { error } = await admin
    .from('account_password_verification_codes')
    .update({ used_at: new Date().toISOString() })
    .eq('id', current.id)

  if (error) throw new AppError('No se pudo verificar el código', error.code)

  return { newEmail: current.new_email }
}
