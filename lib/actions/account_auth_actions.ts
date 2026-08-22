'use server'

import { revalidatePath } from 'next/cache'
import { requireUser } from '@/lib/auth/require_user'
import { createClient } from '@/lib/supabase/server'
import { createAdminClient } from '@/lib/supabase/admin'
import { AppError } from '@/lib/errors/app_error'
import { type ActionState, errorMessage } from './action_state'
import { issuePasswordVerificationCode, verifyAndConsumePasswordCode } from '@/lib/services/account_verification_service'
import { findAuthUserForRecovery } from '@/lib/services/account_recovery_service'
import { sendPasswordVerificationCodeEmail } from '@/lib/email/account_email_service'
import { validateNewPassword } from '@/lib/auth/password_rules'
import { validateEmail } from '@/lib/auth/auth_form_validation'
import { ALREADY_REGISTERED_ERROR } from '@/lib/auth/verification_code_messages'

const CODE_REGEX = /^\d{6}$/
const CHANGE_EMAIL_INTRO_TEXT = 'Usa este código para confirmar tu nuevo correo en Madcarmo.'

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

// Dispara "Cambiar Correo" en Mi Cuenta -> Autenticación. El código se
// envía al correo NUEVO (nunca al actual): es justo lo que prueba que la
// persona controla esa bandeja antes de aplicar el cambio (ver
// confirmEmailChangeAction). El correo actual sale de la sesión
// (requireUser), nunca de un input del formulario.
export async function requestEmailChangeVerificationCodeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()
    const newEmail = (formData.get('newEmail') as string | null)?.trim() ?? ''

    const emailError = validateEmail(newEmail)
    if (emailError) return { error: emailError }

    if (user.email && newEmail.toLowerCase() === user.email.toLowerCase()) {
      return { error: 'Ya estás usando esa dirección de correo.' }
    }

    // Antes de emitir/enviar ningún código: el correo nuevo no puede
    // pertenecer YA a otra cuenta. Reutiliza exactamente la misma
    // verificación de existencia que ya usa "Olvidé mi contraseña" (ver
    // findAuthUserForRecovery en account_recovery_service.ts) — no envía
    // ningún correo por sí sola, solo confirma si la cuenta existe.
    const existingAccount = await findAuthUserForRecovery(newEmail)
    if (existingAccount) return { error: ALREADY_REGISTERED_ERROR }

    const code = await issuePasswordVerificationCode(user.id, 'change_email', newEmail)

    const result = await sendPasswordVerificationCodeEmail(newEmail, code, CHANGE_EMAIL_INTRO_TEXT)
    if (!result.ok) {
      console.error(`Error enviando código de cambio de correo a ${newEmail}:`, result.error)
      return { error: 'No pudimos enviar el código. Intenta nuevamente en unos minutos.' }
    }

    return { success: 'Código enviado' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al solicitar el código de verificación') }
  }
}

// Verifica el código (server-side) y, si es válido, aplica el cambio de
// correo de inmediato usando el cliente ADMIN (no supabase.auth.updateUser()
// de sesión): updateUser({email}) dispara el flujo de doble confirmación
// NATIVO de Supabase (un correo más, con otro mecanismo) — igual motivo por
// el que existe account_password_verification_codes en vez de depender de
// un OTP nativo (ver comentario de la migración original de esa tabla).
// Nuestro código de 6 dígitos ya cumplió esa función; el cambio debe quedar
// aplicado tras validarlo, sin un segundo paso de confirmación. `newEmail`
// sale de la fila del código ya consumido (nunca del formulario) — así es
// imposible que alguien cambie el campo oculto del cliente para terminar
// aplicando un correo distinto al que efectivamente se verificó.
export async function confirmEmailChangeAction(_prevState: ActionState, formData: FormData): Promise<ActionState> {
  try {
    const user = await requireUser()
    const code = (formData.get('code') as string | null)?.trim() ?? ''

    if (!code) return { error: 'Ingresa el código de verificación.' }
    if (!CODE_REGEX.test(code)) return { error: 'El código debe tener 6 dígitos.' }

    const { newEmail } = await verifyAndConsumePasswordCode(user.id, code, 'change_email')
    if (!newEmail) throw new AppError('No se pudo aplicar el cambio de correo. Intenta nuevamente.', 'MISSING_NEW_EMAIL')

    const admin = createAdminClient()
    const { error } = await admin.auth.admin.updateUserById(user.id, { email: newEmail, email_confirm: true })
    if (error) throw new AppError('No se pudo aplicar el cambio de correo. Intenta nuevamente.', error.code ?? 'EMAIL_UPDATE_FAILED')

    revalidatePath('/mi-cuenta/autenticacion')
    return { success: 'Tu correo se ha actualizado correctamente.' }
  } catch (err) {
    return { error: errorMessage(err, 'Ocurrió un error al verificar el código') }
  }
}
