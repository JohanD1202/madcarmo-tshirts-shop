'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth/require_user'
import { createClient } from '@/lib/supabase/server'
import { AppError } from '@/lib/errors/app_error'
import { type ActionState, errorMessage } from './action_state'
import { issuePasswordVerificationCode, verifyAndConsumePasswordCode } from '@/lib/services/account_verification_service'
import { sendPasswordVerificationCodeEmail } from '@/lib/email/account_email_service'

const CODE_REGEX = /^\d{6}$/
const PASSWORD_MIN_LENGTH = 8

// Dispara tanto el envío inicial ("Definir contraseña") como "Reenviar
// Código": ambos son la misma operación (invalidar el anterior, generar
// uno nuevo, reiniciar expiración y cooldown — ver
// account_verification_service.ts). El email del destinatario sale de la
// sesión del servidor (requireUser), nunca de un input del formulario.
export async function requestPasswordVerificationCodeAction(): Promise<ActionState> {
  try {
    const user = await requireUser()
    if (!user.email) throw new AppError('Tu cuenta no tiene un correo asociado', 'MISSING_EMAIL')

    const code = await issuePasswordVerificationCode(user.id, 'set_password')

    const result = await sendPasswordVerificationCodeEmail(user.email, code)
    if (!result.ok) {
      console.error(`Error enviando código de verificación a ${user.email}:`, result.error)
      return { error: 'No pudimos enviar el código. Intenta nuevamente en unos minutos.' }
    }

    return { success: 'Código enviado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al solicitar el código de verificación') }
  }
}

// Traduce los códigos documentados de auth-js para updateUser({password})
// (ver supabase.com/docs/guides/auth/debugging/error-codes) a mensajes que
// no exponen detalles internos. reauthentication_needed es el caso a
// vigilar: solo ocurre si "Secure password change" está habilitado en el
// dashboard de Supabase (Authentication > Providers > Email) Y la sesión
// no es "reciente" (<24h) — no está implementado un segundo flujo de
// reautenticación con nonce acá porque nuestro propio código de 6 dígitos
// ya cumple el mismo propósito (probar que el usuario controla ese
// correo); si ese toggle está activo en el proyecto, este flujo debe
// desactivarlo o extenderse para llamar reauthenticate() antes de
// updateUser(), lo cual queda fuera de este cambio.
function mapUpdatePasswordError(code: string | undefined): string {
  switch (code) {
    case 'weak_password':
      return 'La contraseña no cumple los requisitos de seguridad.'
    case 'same_password':
      return 'La nueva contraseña debe ser diferente a tu contraseña actual.'
    case 'reauthentication_needed':
      return 'Por seguridad, cierra sesión, vuelve a iniciar sesión e intenta definir tu contraseña de nuevo.'
    case 'session_not_found':
    case 'session_expired':
      return 'Tu sesión expiró. Vuelve a iniciar sesión e intenta de nuevo.'
    case 'over_request_rate_limit':
      return 'Demasiados intentos. Espera unos minutos e intenta de nuevo.'
    default:
      return 'No se pudo guardar la contraseña. Intenta nuevamente.'
  }
}

function validateNewPassword(password: string, confirmPassword: string): string | null {
  if (!password) return 'Ingresa una nueva contraseña.'
  if (password.length < PASSWORD_MIN_LENGTH) return 'La contraseña debe tener mínimo 8 caracteres.'
  if (!/[0-9]/.test(password)) return 'La contraseña debe contener al menos un número.'
  if (!/[A-Z]/.test(password)) return 'La contraseña debe contener al menos una letra mayúscula.'
  if (!confirmPassword) return 'Confirma tu contraseña.'
  if (password !== confirmPassword) return 'Las contraseñas no coinciden.'
  return null
}

// Verifica el código (server-side, nunca confía en el cliente) y, si es
// válido, establece la contraseña con la API de Supabase Auth —
// exclusivamente ahí, nunca en profiles ni en tabla propia.
export async function setAccountPasswordAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()

    const code = (formData.get('code') as string | null)?.trim() ?? ''
    const password = (formData.get('password') as string | null) ?? ''
    const confirmPassword = (formData.get('confirmPassword') as string | null) ?? ''

    if (!code) return { error: 'Ingresa el código de verificación.' }
    if (!CODE_REGEX.test(code)) return { error: 'El código debe tener 6 dígitos.' }

    const passwordError = validateNewPassword(password, confirmPassword)
    if (passwordError) return { error: passwordError }

    await verifyAndConsumePasswordCode(user.id, code, 'set_password')

    // Cliente atado a la sesión del usuario (NO createAdminClient/service
    // role): updateUser() opera sobre "el usuario de esta sesión", nunca
    // sobre un id arbitrario, así que es imposible que esta acción toque
    // la cuenta de otra persona. Es también la MISMA cuenta de Supabase
    // Auth de siempre (mismo user.id) — updateUser nunca crea una cuenta
    // nueva, solo añade encrypted_password a la existente. Confirmado
    // contra supabase/auth#2085: en una cuenta que solo tenía Google, esto
    // deja a signInWithPassword({email, password}) funcionando de
    // inmediato con esa MISMA cuenta.
    const supabase = await createClient()
    // data.has_password: ver comentario extendido en
    // app/mi-cuenta/autenticacion/page.tsx — es un indicador de UI
    // best-effort, nunca la fuente de verdad de si el usuario puede
    // autenticarse con contraseña (esa fuente vive enteramente dentro de
    // GoTrue/Postgres, en auth.users.encrypted_password, y no es legible
    // desde el SDK de cliente ni de servidor).
    const { error } = await supabase.auth.updateUser({ password, data: { has_password: true } })
    if (error) throw new AppError(mapUpdatePasswordError(error.code), error.code ?? 'PASSWORD_UPDATE_FAILED')

    revalidatePath('/mi-cuenta/autenticacion')
    return { success: 'Tu contraseña se ha definido correctamente.' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al guardar tu contraseña') }
  }
}
