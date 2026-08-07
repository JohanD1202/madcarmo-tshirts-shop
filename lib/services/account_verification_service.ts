import { randomInt, createHash } from 'crypto'
import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'

// account_password_verification_codes (ver
// 20260807000000_account_password_verification_codes.sql) tiene RLS
// deny-all: ningún cliente autenticado/anónimo puede leerla o escribirla,
// solo el service_role. Por eso este servicio usa exclusivamente
// createAdminClient() — nunca el cliente de sesión normal — igual patrón
// que order_notifications_service.ts con get_admin_emails.
export const CODE_EXPIRATION_MINUTES = 10
const RESEND_COOLDOWN_SECONDS = 60
const MAX_ATTEMPTS = 5

const CODE_COLUMNS = 'id, code_hash, attempts, expires_at, used_at, created_at'

function hashCode(code: string): string {
  return createHash('sha256').update(code).digest('hex')
}

// crypto.randomInt (no Math.random): el código es un secreto de un solo
// uso, necesita el mismo nivel de aleatoriedad que cualquier token de
// sesión.
function generateSixDigitCode(): string {
  return String(randomInt(0, 1_000_000)).padStart(6, '0')
}

type CodeRow = {
  id: string
  code_hash: string
  attempts: number
  expires_at: string
  used_at: string | null
  created_at: string
}

async function getLatestUnusedCode(profileId: string): Promise<CodeRow | null> {
  const admin = createAdminClient()
  const { data, error } = await admin
    .from('account_password_verification_codes')
    .select(CODE_COLUMNS)
    .eq('profile_id', profileId)
    .is('used_at', null)
    .order('created_at', { ascending: false })
    .limit(1)
    .maybeSingle()

  if (error) throw new AppError('No se pudo consultar el código de verificación', error.code)

  return data as CodeRow | null
}

// Genera, guarda y devuelve un nuevo código de 6 dígitos para el perfil,
// invalidando cualquier código anterior sin usar (como mucho un código
// vivo por perfil a la vez) y respetando el cooldown de reenvío. El código
// en claro solo vive en el valor de retorno — para enviarlo por correo
// inmediatamente — nunca se persiste sin hashear.
export async function issuePasswordVerificationCode(profileId: string): Promise<string> {
  const admin = createAdminClient()

  const previous = await getLatestUnusedCode(profileId)
  if (previous) {
    const secondsSinceLastSend = (Date.now() - new Date(previous.created_at).getTime()) / 1000
    if (secondsSinceLastSend < RESEND_COOLDOWN_SECONDS) {
      throw new AppError('Espera unos segundos antes de solicitar un nuevo código.', 'COOLDOWN_ACTIVE')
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
    code_hash: hashCode(code),
    expires_at: expiresAt,
  })

  if (insertError) throw new AppError('No se pudo generar el código de verificación', insertError.code)

  return code
}

// Verifica el código ingresado contra el último código sin usar del
// perfil y, si coincide, lo marca como consumido (un solo uso). Nunca
// confía en el profileId del cliente sin más: quien llama debe resolverlo
// desde requireUser() en el server action, no desde el formulario.
export async function verifyAndConsumePasswordCode(profileId: string, code: string): Promise<void> {
  const admin = createAdminClient()
  const current = await getLatestUnusedCode(profileId)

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
}
